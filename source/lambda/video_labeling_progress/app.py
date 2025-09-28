import json
import os
import boto3
from aws_lambda_powertools import Logger
from aws_lambda_powertools import Tracer
from aws_lambda_powertools import Metrics
from aws_lambda_powertools.metrics import MetricUnit

logger = Logger()
tracer = Tracer()
metrics = Metrics(namespace="VideoLabelingProgress")

# Initialize AWS clients
labeling_task_function = os.environ['LABELING_TASK_FUNCTION_NAME']
lambda_client = boto3.client('lambda')

@tracer.capture_lambda_handler
@metrics.log_metrics(capture_cold_start_metric=True)
def lambda_handler(event, context):
    """Handle SQS messages for video labeling progress updates."""
    try:
        for record in event['Records']:
            try:
                # Parse message body
                message = json.loads(record['body'])
                task_id = message['task_id']
                video_path = message['video_path']
                output_file = message['output_file']
                labeling_success = message['labeling_success']
                labels = message['labels']
                
                # Prepare event for labeling task lambda
                lambda_event = {
                    "resource": f"/api/tasks/{task_id}/increment-video-process",
                    "path": f"/api/tasks/{task_id}/increment-video-process",
                    "httpMethod": "POST",
                    "body": json.dumps({
                        "isSuccess": labeling_success,
                        "video_path": video_path,
                        "output_file": output_file,
                        "labels": labels
                    })
                }
                
                # Invoke labeling task lambda
                response = lambda_client.invoke(
                    FunctionName=labeling_task_function,
                    InvocationType='RequestResponse',
                    Payload=json.dumps(lambda_event)
                )
                
                # Parse lambda response
                response_payload = json.loads(response['Payload'].read())
                if response_payload['statusCode'] != 200:
                    raise Exception(f"Lambda invocation failed: {response_payload['body']}")
                
                # Parse API response
                api_response = json.loads(response_payload['body'])
                if api_response['statusCode'] != 200:
                    raise Exception(f"API call failed: {api_response['body']}")
                
                # Parse actual response body
                result = json.loads(api_response['body'])
                
                logger.info(
                    "Successfully incremented video process count",
                    task_id=task_id,
                    is_success=labeling_success,
                    result=result
                )
                metrics.add_metric(
                    name="IncrementVideoProcessSucceeded",
                    unit=MetricUnit.Count,
                    value=1
                )
                    
            except Exception as e:
                logger.error(
                    "Error processing SQS message",
                    error=str(e),
                    message_body=record['body']
                )
                metrics.add_metric(
                    name="ProcessMessageFailed",
                    unit=MetricUnit.Count,
                    value=1
                )
                continue  # Continue processing other messages
                
        return {
            'statusCode': 200,
            'body': json.dumps({'message': 'Successfully processed messages'})
        }
        
    except Exception as e:
        logger.error("Error in lambda handler", error=str(e))
        metrics.add_metric(
            name="HandlerError",
            unit=MetricUnit.Count,
            value=1
        )
        return {
            'statusCode': 500,
            'body': json.dumps({'message': 'Error processing messages'})
        }
