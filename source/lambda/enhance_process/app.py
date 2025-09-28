import os
import json
import boto3
import logging
import urllib.request
import urllib.parse
import time
from urllib.error import URLError, HTTPError
from datetime import datetime, timedelta

# Set up logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Environment variables
COSMOS_API_KEY = os.environ.get('COSMOS_API_KEY')
ENHENCE_API_URL = os.environ.get('ENHENCE_API_URL')
ENHANCE_TASK_TABLE = os.environ.get('ENHANCE_TASK_TABLE')

# Initialize DynamoDB client
dynamodb = boto3.resource('dynamodb')
table = dynamodb.Table(ENHANCE_TASK_TABLE)

def lambda_handler(event, context):
    """
    Process enhance scene requests from SQS queue
    """
    logger.info(f"Event: {json.dumps(event)}")
    
    # Process each SQS record
    for record in event['Records']:
        try:
            # Parse the SQS message
            message_body = json.loads(record['body'])
            task_id = message_body['task_id']
            scene_description = message_body['scene_description']
            scene_type = message_body['SceneType']
            scene_uuid = message_body['uuid']
            
            logger.info(f"Processing task {task_id} for scene {scene_uuid}")
            
            # Update task status to processing
            update_task_status(task_id, 'processing', progress=0)
            
            # Call the enhance API
            result = call_enhance_api(scene_description, scene_uuid, scene_type)
            
            # Update task status to completed with result
            update_task_status(task_id, 'completed', progress=100, result=result)
            
            logger.info(f"Successfully completed task {task_id}")
            
        except Exception as e:
            logger.error(f"Error processing record: {str(e)}")
            
            # Try to extract task_id for error reporting
            try:
                message_body = json.loads(record['body'])
                task_id = message_body.get('task_id', 'unknown')
                update_task_status(task_id, 'failed', error_message=str(e))
            except:
                logger.error("Could not update task status for failed record")
    
    return {'statusCode': 200}

def update_task_status(task_id, status, progress=None, result=None, error_message=None):
    """
    Update task status in DynamoDB
    """
    try:
        update_expression = "SET task_status = :status, updated_at = :updated_at"
        expression_values = {
            ':status': status,
            ':updated_at': datetime.utcnow().isoformat()
        }
        
        # Initialize expression attribute names for reserved keywords
        expression_names = {}
        
        if progress is not None:
            update_expression += ", progress = :progress"
            expression_values[':progress'] = progress
            
        if result is not None:
            # Use expression attribute name for the reserved keyword 'result'
            update_expression += ", #result_attr = :result"
            expression_values[':result'] = result
            expression_names['#result_attr'] = 'result'
            
        if error_message is not None:
            update_expression += ", error_message = :error_message"
            expression_values[':error_message'] = error_message
        
        update_params = {
            'Key': {'task_id': task_id},
            'UpdateExpression': update_expression,
            'ExpressionAttributeValues': expression_values
        }
        
        # Only include ExpressionAttributeNames if we have entries
        if expression_names:
            update_params['ExpressionAttributeNames'] = expression_names
            
        table.update_item(**update_params)
        
        logger.info(f"Updated task {task_id} status to {status}")
        
    except Exception as e:
        logger.error(f"Error updating task status: {str(e)}")
        # Re-raise the exception so it can be handled by the caller
        raise

def call_enhance_api(scene_description, scene_uuid, scene_type):
    """
    Call the external enhance API
    """
    try:
        # Prepare request data
        request_data = {
            'scene_description': scene_description,
            'uuid': scene_uuid,
            'SceneType': scene_type
        }
        
        # Prepare headers
        headers = {
            'x-api-key': COSMOS_API_KEY,
            'Content-Type': 'application/json'
        }
        
        # Prepare request
        data = json.dumps(request_data).encode('utf-8')
        req = urllib.request.Request(
            ENHENCE_API_URL,
            data=data,
            headers=headers,
            method='POST'
        )
        
        # Make request with timeout handling
        start_time = time.time()
        with urllib.request.urlopen(req, timeout=110) as response:  # 110s timeout, less than Lambda timeout
            response_body = response.read().decode('utf-8')
            elapsed_time = time.time() - start_time
            logger.info(f"API call completed in {elapsed_time:.2f} seconds")
            
            try:
                return json.loads(response_body)
            except:
                return {"raw_response": response_body}
                
    except HTTPError as e:
        logger.error(f"HTTP Error: {e.code} - {e.reason}")
        error_body = e.read().decode('utf-8')
        try:
            error_json = json.loads(error_body)
            raise Exception(f"API Error: {error_json}")
        except:
            raise Exception(f"HTTP Error: {e.code} - {e.reason}: {error_body}")
            
    except URLError as e:
        logger.error(f"URL Error: {e.reason}")
        raise Exception(f"URL Error: {e.reason}")
        
    except Exception as e:
        logger.error(f"Error calling enhance API: {str(e)}")
        raise Exception(f"Error calling enhance API: {str(e)}")
