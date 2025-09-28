import os
import json
import boto3
import logging
import urllib.request
import urllib.parse
import uuid
from urllib.error import URLError, HTTPError
from http.client import HTTPResponse
from datetime import datetime, timedelta
from decimal import Decimal

# Set up logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Custom JSON encoder to handle Decimal types
class DecimalEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, Decimal):
            return float(obj)
        return super(DecimalEncoder, self).default(obj)

# Environment variables
COSMOS_API_KEY = os.environ.get('COSMOS_API_KEY')
COSMOS_SERVER_URL = os.environ.get('COSMOS_SERVER_URL', 'http://54.202.70.20:8080')
ENHENCE_API_URL = os.environ.get('ENHENCE_API_URL', 'https://olg7i626u1.execute-api.us-west-2.amazonaws.com/prod/enhence')
LIBRARY_API_URL = os.environ.get('LIBRARY_API_URL', 'https://olg7i626u1.execute-api.us-west-2.amazonaws.com/prod/library')
ENHANCE_TASK_TABLE = os.environ.get('ENHANCE_TASK_TABLE')
ENHANCE_TASK_QUEUE = os.environ.get('ENHANCE_TASK_QUEUE')

# Initialize AWS clients
dynamodb = boto3.resource('dynamodb')
sqs = boto3.client('sqs')

def lambda_handler(event, context):
    """
    Main Lambda handler function that routes API requests based on the path and method
    """
    logger.info(f"Event: {json.dumps(event)}")
    
    try:
        # Get the path and HTTP method
        path = event.get('path', '')
        http_method = event.get('httpMethod', '')
        
        # Route the request based on path and method
        if path == '/api/cosmos/enhance' and http_method == 'POST':
            return handle_enhance_scene_async(event)
        elif path.startswith('/api/cosmos/enhance-task/') and http_method == 'GET':
            return handle_get_enhance_task_status(event)
        elif path == '/api/cosmos/library' and http_method == 'GET':
            return handle_list_scenes(event)
        elif path.startswith('/api/cosmos/library/') and http_method == 'GET':
            return handle_get_scene(event)
        elif path == '/api/cosmos/generate' and http_method == 'POST':
            return handle_generate_video(event)
        elif path.startswith('/api/cosmos/status/') and http_method == 'GET':
            return handle_check_status(event)
        elif path == '/api/cosmos/health' and http_method == 'GET':
            return handle_health_check(event)
        else:
            return {
                'statusCode': 400,
                'headers': get_cors_headers(),
                'body': json.dumps({'message': 'Invalid path or method'}, cls=DecimalEncoder)
            }
            
    except Exception as e:
        logger.error(f"Error in lambda_handler: {str(e)}")
        return {
            'statusCode': 500,
            'headers': get_cors_headers(),
            'body': json.dumps({'message': f'Internal server error: {str(e)}'}, cls=DecimalEncoder)
        }

def handle_enhance_scene_async(event):
    """
    Handle the enhance scene API call asynchronously - creates task and sends to SQS
    """
    try:
        # Parse request body
        body = json.loads(event.get('body', '{}'))
        scene_description = body.get('scene_description')
        scene_type = body.get('SceneType', 'SingleView')
        scene_uuid = body.get('uuid', str(uuid.uuid4()))
        
        # Validate required parameters
        if not scene_description:
            return {
                'statusCode': 400,
                'headers': get_cors_headers(),
                'body': json.dumps({'message': 'Missing scene_description parameter'}, cls=DecimalEncoder)
            }
        
        # Generate task ID
        task_id = str(uuid.uuid4())
        
        # Create task record in DynamoDB
        table = dynamodb.Table(ENHANCE_TASK_TABLE)
        ttl = int((datetime.utcnow() + timedelta(days=7)).timestamp())  # 7 days TTL
        
        table.put_item(
            Item={
                'task_id': task_id,
                'task_status': 'pending',
                'scene_description': scene_description,
                'scene_type': scene_type,
                'scene_uuid': scene_uuid,
                'created_at': datetime.utcnow().isoformat(),
                'updated_at': datetime.utcnow().isoformat(),
                'progress': 0,
                'ttl': ttl
            }
        )
        
        # Send message to SQS queue
        message_body = {
            'task_id': task_id,
            'scene_description': scene_description,
            'SceneType': scene_type,
            'uuid': scene_uuid
        }
        
        sqs.send_message(
            QueueUrl=ENHANCE_TASK_QUEUE,
            MessageBody=json.dumps(message_body)
        )
        
        logger.info(f"Created async task {task_id} for scene {scene_uuid}")
        
        return {
            'statusCode': 200,
            'headers': get_cors_headers(),
            'body': json.dumps({
                'task_id': task_id,
                'status': 'pending',
                'message': 'Enhancement task submitted successfully'
            }, cls=DecimalEncoder)
        }
        
    except Exception as e:
        logger.error(f"Error in handle_enhance_scene_async: {str(e)}")
        return {
            'statusCode': 500,
            'headers': get_cors_headers(),
            'body': json.dumps({'message': f'Error submitting enhancement task: {str(e)}'}, cls=DecimalEncoder)
        }

def handle_get_enhance_task_status(event):
    """
    Handle getting the status of an enhance task
    """
    try:
        # Extract the task_id from the path
        path_parts = event.get('path', '').split('/')
        if len(path_parts) < 4:
            return {
                'statusCode': 400,
                'headers': get_cors_headers(),
                'body': json.dumps({'message': 'Invalid path format, expected /api/cosmos/enhance-task/{task_id}'}, cls=DecimalEncoder)
            }
            
        task_id = path_parts[4]
        
        # Get task from DynamoDB
        table = dynamodb.Table(ENHANCE_TASK_TABLE)
        response = table.get_item(Key={'task_id': task_id})
        
        if 'Item' not in response:
            return {
                'statusCode': 404,
                'headers': get_cors_headers(),
                'body': json.dumps({'message': 'Task not found'}, cls=DecimalEncoder)
            }
        
        task = response['Item']
        
        return {
            'statusCode': 200,
            'headers': get_cors_headers(),
            'body': json.dumps({
                'task_id': task['task_id'],
                'status': task['task_status'],
                'progress': task.get('progress', 0),
                'created_at': task['created_at'],
                'updated_at': task['updated_at'],
                'result': task.get('result'),
                'error_message': task.get('error_message'),
                'scene_uuid': task.get('scene_uuid'),
                'scene_description': task.get('scene_description'),
                'scene_type': task.get('scene_type')
            }, cls=DecimalEncoder)
        }
        
    except Exception as e:
        logger.error(f"Error in handle_get_enhance_task_status: {str(e)}")
        return {
            'statusCode': 500,
            'headers': get_cors_headers(),
            'body': json.dumps({'message': f'Error getting task status: {str(e)}'}, cls=DecimalEncoder)
        }

def handle_list_scenes(event):
    """
    Handle the list scenes API call - gets all scenes from the library API
    """
    try:
        # Get query parameters
        query_params = event.get('queryStringParameters') or {}
        limit = query_params.get('limit', '50')
        next_token = query_params.get('nextToken', '')
        
        # Build the query string
        query_string = f"?limit={limit}"
        if next_token:
            query_string += f"&nextToken={next_token}"
            
        # Call the library API
        response = call_external_api(
            f"{LIBRARY_API_URL}{query_string}", 
            method='GET', 
            headers={'x-api-key': COSMOS_API_KEY}
        )
        
        return {
            'statusCode': 200,
            'headers': get_cors_headers(),
            'body': json.dumps(response, cls=DecimalEncoder)
        }
        
    except Exception as e:
        logger.error(f"Error in handle_list_scenes: {str(e)}")
        return {
            'statusCode': 500,
            'headers': get_cors_headers(),
            'body': json.dumps({'message': f'Error listing scenes: {str(e)}'}, cls=DecimalEncoder)
        }

def handle_get_scene(event):
    """
    Handle the get scene API call - gets a specific scene from the library API
    """
    try:
        # Extract the UUID from the path
        path_parts = event.get('path', '').split('/')
        if len(path_parts) < 4:
            return {
                'statusCode': 400,
                'headers': get_cors_headers(),
                'body': json.dumps({'message': 'Invalid path format, expected /api/cosmos/library/{uuid}'}, cls=DecimalEncoder)
            }
            
        uuid = path_parts[4]
        
        # Call the library API
        response = call_external_api(
            f"{LIBRARY_API_URL}/{uuid}", 
            method='GET', 
            headers={'x-api-key': COSMOS_API_KEY}
        )
        
        return {
            'statusCode': 200,
            'headers': get_cors_headers(),
            'body': json.dumps(response, cls=DecimalEncoder)
        }
        
    except Exception as e:
        logger.error(f"Error in handle_get_scene: {str(e)}")
        return {
            'statusCode': 500,
            'headers': get_cors_headers(),
            'body': json.dumps({'message': f'Error getting scene: {str(e)}'}, cls=DecimalEncoder)
        }

def handle_generate_video(event):
    """
    Handle the generate video API call - posts the UUID to the generation API
    """
    try:
        # Parse request body
        body = json.loads(event.get('body', '{}'))
        uuid = body.get('uuid')
        
        # Validate required parameters
        if not uuid:
            return {
                'statusCode': 400,
                'headers': get_cors_headers(),
                'body': json.dumps({'message': 'Missing uuid parameter'}, cls=DecimalEncoder)
            }
            
        # Prepare request data
        request_data = {'uuid': uuid}
        
        # Send request to Cosmos Server
        response = call_external_api(
            f"{COSMOS_SERVER_URL}/generate", 
            method='POST', 
            data=request_data
        )
        
        return {
            'statusCode': 200,
            'headers': get_cors_headers(),
            'body': json.dumps(response, cls=DecimalEncoder)
        }
        
    except Exception as e:
        logger.error(f"Error in handle_generate_video: {str(e)}")
        return {
            'statusCode': 500,
            'headers': get_cors_headers(),
            'body': json.dumps({'message': f'Error generating video: {str(e)}'}, cls=DecimalEncoder)
        }

def handle_check_status(event):
    """
    Handle the check status API call - gets the status of a video generation task
    """
    try:
        # Extract the UUID from the path
        path_parts = event.get('path', '').split('/')
        if len(path_parts) < 4:
            return {
                'statusCode': 400,
                'headers': get_cors_headers(),
                'body': json.dumps({'message': 'Invalid path format, expected /api/cosmos/status/{uuid}'}, cls=DecimalEncoder)
            }
            
        uuid = path_parts[4]
        
        # Call the status API
        response = call_external_api(
            f"{COSMOS_SERVER_URL}/status/{uuid}", 
            method='GET'
        )
        
        return {
            'statusCode': 200,
            'headers': get_cors_headers(),
            'body': json.dumps(response, cls=DecimalEncoder)
        }
        
    except Exception as e:
        logger.error(f"Error in handle_check_status: {str(e)}")
        return {
            'statusCode': 500,
            'headers': get_cors_headers(),
            'body': json.dumps({'message': f'Error checking status: {str(e)}'}, cls=DecimalEncoder)
        }

def handle_health_check(event):
    """
    Handle the health check API call - checks the status of the Cosmos server
    """
    try:
        # Call the health API
        response = call_external_api(
            f"{COSMOS_SERVER_URL}/health", 
            method='GET'
        )
        
        return {
            'statusCode': 200,
            'headers': get_cors_headers(),
            'body': json.dumps(response, cls=DecimalEncoder)
        }
        
    except Exception as e:
        logger.error(f"Error in handle_health_check: {str(e)}")
        return {
            'statusCode': 500,
            'headers': get_cors_headers(),
            'body': json.dumps({'message': f'Error checking health: {str(e)}'}, cls=DecimalEncoder)
        }

def call_external_api(url, method='GET', data=None, headers=None):
    """
    Helper function to call external APIs
    """
    try:
        # Prepare headers
        if headers is None:
            headers = {}
            
        # Add Content-Type for POST requests with data
        if method == 'POST' and data:
            headers['Content-Type'] = 'application/json'
            
        # Prepare request
        if data:
            data = json.dumps(data).encode('utf-8')
            
        req = urllib.request.Request(
            url,
            data=data,
            headers=headers,
            method=method
        )
        
        # Make request
        with urllib.request.urlopen(req) as response:
            response_body = response.read().decode('utf-8')
            try:
                # Parse JSON response - this won't have Decimals yet since it's coming from an external API
                return json.loads(response_body)
            except:
                return {"raw_response": response_body}
            
    except HTTPError as e:
        logger.error(f"HTTP Error: {e.code} - {e.reason}")
        error_body = e.read().decode('utf-8')
        try:
            error_json = json.loads(error_body)
            return error_json
        except:
            raise Exception(f"HTTP Error: {e.code} - {e.reason}: {error_body}")
            
    except URLError as e:
        logger.error(f"URL Error: {e.reason}")
        raise Exception(f"URL Error: {e.reason}")
        
    except Exception as e:
        logger.error(f"Error calling API: {str(e)}")
        raise Exception(f"Error calling API: {str(e)}")

def get_cors_headers():
    """
    Get the CORS headers
    """
    return {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Api-Key',
        'Content-Type': 'application/json'
    }
