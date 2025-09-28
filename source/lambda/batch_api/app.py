import json
import os
import boto3
import uuid
from aws_lambda_powertools.event_handler import APIGatewayRestResolver
from aws_lambda_powertools.utilities.typing import LambdaContext
from aws_lambda_powertools.logging import correlation_paths
from aws_lambda_powertools import Logger
from aws_lambda_powertools import Tracer
from aws_lambda_powertools import Metrics
from aws_lambda_powertools.metrics import MetricUnit
from urllib.parse import urlparse

# Initialize powertools
logger = Logger()
tracer = Tracer()
metrics = Metrics(namespace="BatchAPI")

# Initialize AWS clients
lambda_client = boto3.client('lambda')
s3 = boto3.client('s3')
batch = boto3.client('batch')

def get_s3_prefix_paths(bucket, prefix): 
    """list all objects under the given prefix in the bucket, return paths[] with all video files' s3 path."""
    if prefix.lower().endswith(('.mp4', '.mov', '.avi', '.mkv', '.wmv', '.flv')):
        return [prefix]

    if prefix.endswith('/'):
        try:
            paginator = s3.get_paginator('list_objects_v2')
            paths = []
            
            for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
                if 'Contents' in page:
                    for obj in page['Contents']:
                        if not obj['Key'].endswith('/') and obj['Key'].lower().endswith(('.mp4', '.mov', '.avi', '.mkv', '.wmv', '.flv')):  # Filter video files
                            paths.append(obj['Key'])
            
            return paths
        except Exception as e:
            logger.error(f"Failed to list objects in bucket", extra={"bucket": bucket, "prefix": prefix, "error": str(e)})
            raise Exception(f"Failed to list objects in bucket {bucket} with prefix {prefix}: {str(e)}")
    else:
        return []

@tracer.capture_method
def submit_video_labeling_job(job_queue, job_definition, task_id, 
                              model_endpoint, model_request_headers,
                              task_prompt, video_paths, output_path, 
                              frame_width, frame_interval, upload_bucket, sqs_topic):
    """Submit a video labeling job for multiple videos
    
    Args:
        job_queue: AWS Batch job queue name
        job_definition: AWS Batch job definition name
        task_id: Current labeling task id
        model_endpoint: Labeling task model's URL endpoint
        model_request_headers: Labeling task model's request headers
        task_prompt: Labeling task prompt
        video_paths: List of S3 paths to video files
        output_path: S3 path for output frames
        frame_width: Width to resize frames to
        frame_interval: Time interval in seconds between frame extractions
        upload_bucket: S3 bucket name for file access
        sqs_topic: Video labeling sqs topic
    """
    # Validate frame_interval is a positive float
    try:
        frame_interval = float(frame_interval)
        if frame_interval <= 0.1:
            raise ValueError("Frame interval must be positive and not less than 0.1 seconds")
    except (TypeError, ValueError) as e:
        logger.error("Invalid frame interval", extra={"frame_interval": frame_interval, "error": str(e)})
        raise Exception(f"Invalid frame interval: {str(e)}")
    try:
        response = batch.submit_job(
            jobName=f'video-labeling-{uuid.uuid4()}',
            jobQueue=job_queue,
            jobDefinition=job_definition,
            containerOverrides={
                'command': [
                    '--task-id', task_id,
                    '--model-endpoint', model_endpoint,
                    '--model-request-headers', model_request_headers,
                    '--task-prompt', task_prompt,
                    '--video-paths', *video_paths,
                    '--output-path', output_path,
                    '--frame-width', str(frame_width),
                    '--frame-interval', str(frame_interval)
                ],
                'environment': [
                    {
                        'name': 'S3_BUCKET',
                        'value': upload_bucket
                    },
                    {
                        'name': 'VIDEO_LABELING_SQS_TOPIC',
                        'value': sqs_topic
                    }
                ]
            }
        )
        return response
    except Exception as e:
        logger.error("Failed to submit batch job", extra={"video_paths": video_paths, "error": str(e)})
        raise Exception(f"Failed to submit job for videos {video_paths}: {str(e)}")
    
@tracer.capture_method
def get_dataset(dataset_id):
    """Get dataset by invoking the dataset API Lambda function
    
    Args:
        dataset_id: The ID of the dataset to retrieve
        
    Returns:
        dict: Dataset information from the dataset API
        
    Raises:
        Exception: If dataset not found or error occurs during retrieval
    """
    try:
        # Invoke dataset API Lambda
        response = lambda_client.invoke(
            FunctionName=os.environ['DATASET_FUNCTION_NAME'],
            InvocationType='RequestResponse',
            Payload=json.dumps({
                'httpMethod': 'GET',
                'path': f'/api/datasets/{dataset_id}'
            })
        )
        
        # Parse response
        response_payload = json.loads(response['Payload'].read().decode())
        if response_payload['statusCode'] != 200:
            raise Exception(f"Failed to get dataset: {response_payload['body']}")
            
        dataset_response = json.loads(response_payload['body'])
        if dataset_response['statusCode'] != 200:
            raise Exception(f"Failed to get dataset: {dataset_response['body']}")
            
        dataset = json.loads(dataset_response['body'])
        return dataset
    except Exception as e:
        logger.error("Error retrieving dataset", extra={"dataset_id": dataset_id, "error": str(e)})
        raise Exception(f"Error retrieving dataset {dataset_id}: {str(e)}")

@tracer.capture_method
def get_model(model_id):
    """Get model by invoking the model API Lambda function
    
    Args:
        model_id: The ID of the model to retrieve
        
    Returns:
        dict: Model information from the model API
        
    Raises:
        Exception: If model not found or error occurs during retrieval
    """
    try:
        # Invoke model API Lambda
        response = lambda_client.invoke(
            FunctionName=os.environ['MODEL_FUNCTION_NAME'],
            InvocationType='RequestResponse',
            Payload=json.dumps({
                'httpMethod': 'GET',
                'path': f'/api/models/{model_id}'
            })
        )
        
        # Parse response
        response_payload = json.loads(response['Payload'].read().decode())
        if response_payload['statusCode'] != 200:
            raise Exception(f"Failed to get model: {response_payload['body']}")
            
        model_response = json.loads(response_payload['body'])
        if model_response['statusCode'] != 200:
            raise Exception(f"Failed to get model: {model_response['body']}")
            
        model = json.loads(model_response['body'])
        return model
    except Exception as e:
        logger.error("Error retrieving model", extra={"model_id": model_id, "error": str(e)})
        raise Exception(f"Error retrieving model {model_id}: {str(e)}")

@tracer.capture_method
def update_task_status(task_id, video_total):
    """Update task's video_total and status to RUNNING
    
    Args:
        task_id: The ID of the task to update
        video_total: Total number of videos to process
        
    Raises:
        Exception: If update fails
    """
    try:
        # Invoke labeling task API Lambda
        response = lambda_client.invoke(
            FunctionName=os.environ['LABELING_TASK_FUNCTION_NAME'],
            InvocationType='RequestResponse',
            Payload=json.dumps({
                'httpMethod': 'PUT',
                'path': f'/api/tasks/{task_id}',
                'body': json.dumps({
                    'video_total': video_total,
                    'video_succeed': 0,
                    'video_failed': 0,
                    'task_status': 'RUNNING'
                })
            })
        )
        
        # Parse response
        response_payload = json.loads(response['Payload'].read().decode())
        if response_payload['statusCode'] not in [200, 201]:
            raise Exception(f"Failed to update task: {response_payload['body']}")
            
        task_response = json.loads(response_payload['body'])
        if task_response['statusCode'] not in [200, 201]:
            raise Exception(f"Failed to update task: {task_response['body']}")
            
        logger.info(f"Updated task {task_id} with video_total={video_total}")
        
    except Exception as e:
        logger.error("Error updating task status", extra={"task_id": task_id, "error": str(e)})
        raise Exception(f"Error updating task {task_id}: {str(e)}")

def get_task(task_id):
    """Get task by invoking the labeling task API Lambda function
    
    Args:
        task_id: The ID of the task to retrieve
        
    Returns:
        dict: Task information from the labeling task API
        
    Raises:
        Exception: If task not found or error occurs during retrieval
    """
    try:
        # Invoke labeling task API Lambda
        response = lambda_client.invoke(
            FunctionName=os.environ['LABELING_TASK_FUNCTION_NAME'],
            InvocationType='RequestResponse',
            Payload=json.dumps({
                'httpMethod': 'GET',
                'path': f'/api/tasks/{task_id}'
            })
        )
        # logger.info("get_task response", extra={"response": response})
        
        # Parse response
        response_payload = json.loads(response['Payload'].read().decode())
        # logger.info("get_task response_payload", extra={"response_payload": response_payload})
        
        if response_payload['statusCode'] != 200:
            raise Exception(f"Failed to get task: {response_payload['body']}")
            
        task_response = json.loads(response_payload['body'])
        if task_response['statusCode'] != 200:
            raise Exception(f"Failed to get task: {task_response['body']}")
            
        task = json.loads(task_response['body'])
        return task
    except Exception as e:
        logger.error("Error retrieving task", extra={"task_id": task_id, "error": str(e)})
        raise Exception(f"Error retrieving task {task_id}: {str(e)}")

@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_REST)
@tracer.capture_lambda_handler
@metrics.log_metrics(capture_cold_start_metric=True)
def lambda_handler(event: dict, context: LambdaContext) -> dict:
    try:
        # Parse request body
        body = json.loads(event['body'])
        task_id = str(body['taskId'])

        # Get task data
        task = get_task(task_id)
        logger.info("Retrieved task data", extra={"task": task})

        model_id = task['model_id']
        model = get_model(model_id)

        model_endpoint = model['model_endpoint']
        model_request_headers = model['model_request_headers']
        task_prompt = task['task_prompt']
        video_path = task['inputs_s3_prefix']
        output_path = task['outputs_s3_prefix']
        frame_width = int(task['frame_width'])
        frame_interval = float(task['frame_interval'])
        
        # Validate frame_interval
        if frame_interval <= 0.1:
            raise ValueError("Frame interval must be positive and not less than 0.1 seconds")

        # Get upload bucket from environment and remove s3:// prefix if present
        upload_bucket = os.environ['UPLOAD_BUCKET'].replace('s3://', '')
        if upload_bucket.endswith('/'):
            upload_bucket = upload_bucket[:-1]

        # Get video_labeling_sqs_topic from environment
        sqs_topic = os.environ['VIDEO_LABELING_SQS_TOPIC']

        # Get job queue and definition from environment
        job_queue = os.environ['VIDEO_LABELING_JOB_QUEUE']
        job_definition = os.environ['VIDEO_LABELING_JOB_DEFINITION']

        # List all video files if video_path is a directory
        video_files = get_s3_prefix_paths(upload_bucket, video_path)

        if not video_files:
            raise Exception(f"No video files found at path: {video_path}")
        
        # Make sure output_path is directory
        if not output_path.endswith('/'):
            output_path = output_path + '/'

        # Update task with video total and status
        update_task_status(task_id, len(video_files))

        # Submit jobs in batches of 10 videos
        job_responses = []
        for i in range(0, len(video_files), 10):
            batch_videos = video_files[i:i+10]
            
            # Submit job for batch
            response = submit_video_labeling_job(
                job_queue, 
                job_definition,
                task_id,
                model_endpoint,
                model_request_headers,
                task_prompt,
                batch_videos,
                output_path,
                frame_width,
                frame_interval,
                upload_bucket,
                sqs_topic
            )
            
            job_responses.append({
                'jobId': response['jobId'],
                'jobName': response['jobName'],
                'videoPaths': batch_videos
            })

        metrics.add_metric(name="SubmitJobsSucceeded", unit=MetricUnit.Count, value=1)
        return {
            'statusCode': 200,
            'headers': {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'OPTIONS,POST',
                'Access-Control-Allow-Headers': 'Content-Type,Authorization'
            },
            'body': json.dumps({
                'jobs': job_responses
            })
        }
    except KeyError as e:
        metrics.add_metric(name="SubmitJobsFailed", unit=MetricUnit.Count, value=1)
        return {
            'statusCode': 400,
            'headers': {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'OPTIONS,POST',
                'Access-Control-Allow-Headers': 'Content-Type,Authorization'
            },
            'body': json.dumps({
                'error': f'Missing required parameter: {str(e)}'
            })
        }
    except Exception as e:
        metrics.add_metric(name="SubmitJobsFailed", unit=MetricUnit.Count, value=1)
        logger.exception("Error processing request")
        return {
            'statusCode': 500,
            'headers': {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'OPTIONS,POST',
                'Access-Control-Allow-Headers': 'Content-Type,Authorization'
            },
            'body': json.dumps({
                'error': str(e)
            })
        }
