#!/usr/bin/env python3
"""
Frame extraction service for video labeling application.
Extracts frames from videos using OpenCV and saves them as JPEG files.
"""

import argparse
import json
import os
import sys
import time
from time import perf_counter
from datetime import datetime
from decimal import Decimal
from urllib.parse import urlparse

import boto3
import cv2
import structlog
from pydantic import BaseModel, Field
from frame_extractor import FrameExtractor
from labeling_worker import LabelingWorker
from video_utils import extract_and_format_model_output

# Configure structured logging
structlog.configure(
    processors=[
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.JSONRenderer(),
    ]
)
logger = structlog.get_logger()

class ExtractionConfig(BaseModel):
    """Configuration for frame extraction."""
    output_path: str = Field(..., description="Path to output directory for frames")
    frame_width: int = Field(1280, description="Width to resize frames to")
    frame_interval: float = Field(1.0, description="Time interval in seconds between frame extractions")

class MetricsRecorder:
    """Records processing metrics to DynamoDB."""
    
    def __init__(self, table_name: str):
        self.dynamodb = boto3.resource('dynamodb')
        self.table = self.dynamodb.Table(table_name)
        self.start_time = time.time()
        self.current_video_path = None
        self.metrics_by_video = {}
        
    def start_video(self, path: str):
        """Start processing a new video."""
        self.current_video_path = path
        self.metrics_by_video[path] = {
            'frames_processed': 0,
            'extraction_error': None,
            'labeling_start_time': None,
            'labeling_duration_seconds': None,
            'labeling_error': None
        }
        
    def increment_frames(self):
        """Increment the processed frames counter for current video."""
        if self.current_video_path:
            self.metrics_by_video[self.current_video_path]['frames_processed'] += 1
        
    def set_extraction_error(self, error: str):
        """Record an error that occurred during frame extraction."""
        if self.current_video_path:
            self.metrics_by_video[self.current_video_path]['extraction_error'] = error

    def start_labeling(self):
        """Record the start time of labeling process."""
        if self.current_video_path:
            self.metrics_by_video[self.current_video_path]['labeling_start_time'] = time.time()

    def end_labeling(self, error: str = None):
        """Record the end of labeling process and any error if occurred."""
        if self.current_video_path and self.metrics_by_video[self.current_video_path]['labeling_start_time']:
            labeling_duration = time.time() - self.metrics_by_video[self.current_video_path]['labeling_start_time']
            self.metrics_by_video[self.current_video_path]['labeling_duration_seconds'] = labeling_duration
            if error:
                self.metrics_by_video[self.current_video_path]['labeling_error'] = error
        
    def save(self):
        """Save metrics to DynamoDB for all processed videos."""
        duration = time.time() - self.start_time
        current_time = int(time.time())
        
        try:
            for video_path, metrics in self.metrics_by_video.items():
                item = {
                    'id': f"frame_extraction_{current_time}_{hash(video_path) & 0xFFFFFFFF}",
                    'timestamp': datetime.utcnow().isoformat(),
                    'video_path': video_path,
                    'frames_processed': metrics['frames_processed'],
                    'duration_seconds': Decimal(str(round(duration, 2))),
                    'extraction_success': metrics['extraction_error'] is None,
                    'extraction_error': metrics['extraction_error'],
                    'labeling_success': metrics['labeling_error'] is None,
                    'labeling_error': metrics['labeling_error'],
                    'labeling_duration_seconds': Decimal(str(round(metrics['labeling_duration_seconds'], 2))) if metrics['labeling_duration_seconds'] else None,
                    'ttl': current_time + (30 * 24 * 60 * 60)  # 30 days expiration
                }
                
                self.table.put_item(Item=item)
                logger.info(
                    "Saved processing metrics",
                    video_path=video_path,
                    frames_processed=metrics['frames_processed'],
                    duration_seconds=round(duration, 2),
                    extraction_success=metrics['extraction_error'] is None,
                    labeling_success=metrics['labeling_error'] is None,
                    labeling_duration=round(metrics['labeling_duration_seconds'], 2) if metrics['labeling_duration_seconds'] else None
                )
        except Exception as e:
            logger.error("Failed to save metrics to DynamoDB", error=str(e))

def get_prefix_without_endings(s3_path):
    # 解析URL
    parsed = urlparse(s3_path)
    # 获取路径部分（移除开头的斜杠）
    path_without_bucket = parsed.path.lstrip('/')
    # 移除扩展名
    prefix = os.path.splitext(path_without_bucket)[0]
    return prefix

def convert_s3_to_local_path(s3_path: str) -> str:
    """Convert S3 path to local mount path"""
    try:
        # Remove s3:// prefix if present
        path = s3_path.replace('s3://', '')
        
        # Split into bucket and key
        parts = path.split('/', 1)
        if len(parts) != 2:
            raise ValueError(f"Invalid S3 path format: {s3_path}")
        
        # Return local mount path
        return os.path.join('/s3_bucket_1', parts[1])
    except Exception as e:
        raise ValueError(f"Failed to convert S3 path {s3_path}: {str(e)}")

def get_required_env_var(name: str) -> str:
    """Get required environment variable or exit with error."""
    value = os.environ.get(name)
    if not value:
        logger.error(f"Required environment variable {name} is not set")
        sys.exit(1)
    return value

def main():
    """Main entry point."""
    # Get required SQS topic from environment
    sqs_topic = get_required_env_var("VIDEO_LABELING_SQS_TOPIC")
    sqs = boto3.client('sqs')
    parser = argparse.ArgumentParser(description="Extract frames from videos")
    parser.add_argument("--task-id", required=True, help="Labeling task ID for querying task details")
    parser.add_argument("--model-endpoint", required=True, help="Labeling task model's URL endpoint")
    parser.add_argument("--model-request-headers", required=True, help="Labeling task model's request headers")
    parser.add_argument("--task-prompt", required=True, help="Labeling task prompt")
    parser.add_argument("--video-paths", required=True, nargs='+', help="Paths to input video files")
    parser.add_argument("--output-path", required=True, help="Path to output directory for .jsonl file")
    parser.add_argument("--frame-width", type=int, default=1280, help="Width to resize frames to")
    parser.add_argument("--frame-interval", type=float, default=1.0, help="Time interval in seconds between frame extractions")
    parser.add_argument("--metrics-table", default="VideoLabelingMetrics", help="DynamoDB table for metrics")
    
    args = parser.parse_args()

    logger.info(f"Processing ad_labeling_task id {args.task_id} , model_endpoint {args.model_endpoint}.")

    local_output_path = os.path.join('/s3_bucket_1', args.output_path)

    config = ExtractionConfig(
        output_path=local_output_path,
        frame_width=args.frame_width,
        frame_interval=args.frame_interval
    )

    labeling_worker = LabelingWorker(local_output_path, 
                                     args.model_endpoint, 
                                     args.model_request_headers, 
                                     args.task_prompt)

    metrics = MetricsRecorder(args.metrics_table)
    
    for video_path in args.video_paths:
        prefix_dir = os.path.splitext(video_path)[0]
        local_frame_cache_path = f"/s3_bucket_1/frame_cache/{prefix_dir}/fw_{args.frame_width}_fi_{args.frame_interval}/"

        local_video_path = os.path.join('/s3_bucket_1', video_path)

        extract_start = perf_counter()
        extract_time = 0
        extraction_success = True

        # Skip if video already processed
        if (not os.path.exists(local_frame_cache_path)) or (not os.listdir(local_frame_cache_path)):
            logger.info(f"Processing video {video_path}, cache path {local_frame_cache_path} .")

            extractor = FrameExtractor(config, metrics, local_video_path, local_frame_cache_path)
            
            try:
                if not extractor.setup():
                    logger.error(f"Failed to setup extractor for video: {video_path}")
                    metrics.set_extraction_error("Failed to setup frame extractor")
                    extraction_success = False
                    continue
                
                success = extractor.process()
                if not success:
                    logger.error(f"Failed to process video: {video_path}")
                    metrics.set_extraction_error("Failed to extract frames")
                    extraction_success = False
                    continue                
            finally:
                extractor.cleanup()
                extract_time = perf_counter() - extract_start
        else:
            logger.info(f"Video {video_path} already processed, cache path {local_frame_cache_path} , frame extraction is skipped.")

        # Process frames with Claude after successful extraction
        metrics.start_labeling()
        labeling_start = perf_counter()
        # labels 在正常解析时是模型输出的json结构（去除不规范的外围格式），故障时是包含error字段的dict
        labeling_success, labels, output_file = labeling_worker.process_video_frames(
            local_video_path,
            local_frame_cache_path
        )
        labeling_time = perf_counter() - labeling_start

        if not labeling_success:
            error_str = labels['error']
            error_msg = f"Failed to process labels for video: {video_path}, error is {error_str}"
            logger.error(error_msg)
            metrics.end_labeling(error=error_msg)
        else:
            metrics.end_labeling()

        # Send message to SQS
        if sqs_topic:
            logger.info(f"Sending message to SQS topic: {sqs_topic}")
            try:
                message = {
                    "task_id": args.task_id,
                    "video_path": video_path,
                    "labeling_success": labeling_success,
                    "extract_time": extract_time,
                    "labeling_time": labeling_time,
                    "labels": labels,
                    "output_file": output_file
                }
                
                # Generate a message deduplication ID based on task_id and video_path
                dedup_id = f"{args.task_id}_{video_path}"
                
                sqs.send_message(
                    QueueUrl=f"{sqs_topic}.fifo",  # Ensure .fifo suffix for FIFO queues
                    MessageBody=json.dumps(message),
                    MessageGroupId=args.task_id,  # Use task_id as message group
                    MessageDeduplicationId=dedup_id  # Prevent duplicate messages
                )
                
                logger.info(
                    "Sent processing results to SQS",
                    video_path=video_path,
                    labeling_success=labeling_success,
                    extract_time=extract_time,
                    labeling_time=labeling_time
                )
            except Exception as e:
                logger.error(
                    "Failed to send message to SQS",
                    video_path=video_path,
                    error=str(e)
                )
        else:
            logger.info("No SQS topic provided, skipping sending message to SQS")
    
    # Save metrics for all videos at the end
    metrics.save()

if __name__ == "__main__":
    main()
