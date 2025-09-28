"""
Labeling worker module for processing extracted frames using Bedrock Claude.
"""

import json
import os
import base64
import structlog
import requests
from typing import List, Dict, Any
from time import perf_counter
from video_utils import build_model_input_with_frames, extract_bedrock_model_id, bedrock_invoke_model, extract_and_format_model_output

logger = structlog.get_logger()

class LabelingWorker:
    """Handles frame labeling using Bedrock Claude."""
    
    def __init__(self, output_path: str, 
                 model_endpoint: str, 
                 model_request_headers: str, 
                 task_prompt: str):
        self.output_path = output_path
        self.model_endpoint = model_endpoint
        self.model_request_headers = model_request_headers
        self.task_prompt = task_prompt

    def process_video_frames(self, video_path: str, frames_dir: str) -> tuple[bool, dict, str]:
        """
        Process frames from a video using Bedrock Claude and save results.
        
        Args:
            video_path: Path to the original video file
            frames_dir: Directory containing the extracted frames
            
        Returns:
            tuple: (success: bool, labels: dict)
                success: True if processing succeeded, False otherwise
                labels: Dictionary containing the labeling results, or None if processing failed
        """

        output_file = None
    
        try:
            os.makedirs(self.output_path, exist_ok=True)

            # Get video filename without extension for output file
            video_filename = os.path.splitext(os.path.basename(video_path))[0]
            output_file = os.path.join(self.output_path, f"{video_filename}.jsonl.out")

            # prepare modelInput and call model API
            frames = []
            for frame_file in sorted(os.listdir(frames_dir)):
                if frame_file.endswith('.jpg') or frame_file.endswith('.jpeg'):
                    with open(os.path.join(frames_dir, frame_file), 'rb') as img_file:
                        frames.append(base64.b64encode(img_file.read()).decode('utf-8'))
            
            modelInput = build_model_input_with_frames(self.task_prompt, frames)
            recordId = video_filename
            bedrock_model_id = extract_bedrock_model_id(self.model_endpoint)
            modelOutput = {}

            start_time = perf_counter()

            try:
                if not bedrock_model_id:
                    response = requests.post(self.model_endpoint, 
                                            headers=self.model_request_headers, 
                                            json=modelInput)
                    modelOutput = response.json() if response.status_code == 200 else {"error": response.text}
                else:
                    modelOutput = bedrock_invoke_model(bedrock_model_id, modelInput)
            except Exception as e:
                modelOutput = {"error": str(e)}

            request_time = perf_counter() - start_time

            output = {
                "recordId": recordId,
                "modelInput": modelInput,
                "modelOutput": modelOutput,
                "metrics": {
                    "request_time": request_time
                }
            }
            
            # Remove existing file if it exists
            if os.path.exists(output_file):
                logger.info("Output file already exists, removing", output_file=output_file)
                os.remove(output_file)
                logger.info("Removed existing output file", output_file=output_file)
                
            # Save results as JSONL
            with open(output_file, 'w') as f:
                json.dump(output, f)
                f.write('\n')
            
            logger.info(
                "Saved labeling results",
                video_path=video_path,
                output_file=output_file
            )

            if 'error' in modelOutput:
                error_str = modelOutput['error']
                logger.error(
                    "Failed to process labeling",
                    video_path=video_path,
                    error=error_str
                )
                return False, {"error": error_str}, output_file
            else:
                logger.info(
                    "Successfully processed labeling",
                    video_path=video_path,
                    output_file=output_file
                )

                # Parse the JSON string into a dictionary
                labels_str = extract_and_format_model_output(output)
                labels = json.loads(labels_str)
                
                return True, labels, output_file
            
        except Exception as e:
            error_str = str(e)
            logger.error(
                "Failed to process labeling",
                video_path=video_path,
                error=error_str
            )
            return False, {"error": error_str}, output_file
