import json
import uuid
import requests
import re
from urllib.parse import unquote
from datetime import datetime
import boto3
from aws_lambda_powertools.event_handler import APIGatewayRestResolver
from aws_lambda_powertools.utilities.typing import LambdaContext
from aws_lambda_powertools.logging import correlation_paths
from aws_lambda_powertools import Logger
from aws_lambda_powertools import Tracer
from aws_lambda_powertools import Metrics
from aws_lambda_powertools.metrics import MetricUnit

app = APIGatewayRestResolver()
tracer = Tracer()
logger = Logger()
metrics = Metrics(namespace="Models")
dynamodb = boto3.resource('dynamodb')
table = dynamodb.Table('ad_models')

@app.get("/api/models")
@tracer.capture_method
def list_models():
    try:
        response = table.scan()
        models = response.get('Items', [])
        
        metrics.add_metric(name="ListModelsSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Listed {len(models)} models")
        
        return {
            "statusCode": 200,
            "body": json.dumps(models)
        }
    except Exception as e:
        metrics.add_metric(name="ListModelsFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error listing models: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error listing models"})
        }

@app.post("/api/models")
@tracer.capture_method
def create_model():
    try:
        body = app.current_event.json_body
        required_fields = ['name', 'model_endpoint', 'model_request_headers', 'default_prompt']
        
        # Validate required fields
        for field in required_fields:
            if field not in body:
                return {
                    "statusCode": 400,
                    "body": json.dumps({"message": f"Missing required field: {field}"})
                }
        
        # Create model item
        model_id = str(uuid.uuid4())
        timestamp = datetime.utcnow().isoformat()
        
        item = {
            'id': model_id,
            'name': body['name'],
            'model_endpoint': body['model_endpoint'],
            'model_request_headers': body['model_request_headers'],
            'default_prompt': body['default_prompt'],
            'created_time': timestamp
        }
        
        table.put_item(Item=item)
        
        metrics.add_metric(name="CreateModelSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Created model {model_id}")
        
        return {
            "statusCode": 201,
            "body": json.dumps(item)
        }
    except Exception as e:
        metrics.add_metric(name="CreateModelFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error creating model: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error creating model"})
        }

@app.get("/api/models/<model_id>")
@tracer.capture_method
def get_model(model_id):
    try:
        response = table.get_item(Key={'id': model_id})
        model = response.get('Item')
        
        if not model:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Model not found"})
            }
        
        metrics.add_metric(name="GetModelSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Retrieved model {model_id}")
        
        return {
            "statusCode": 200,
            "body": json.dumps(model)
        }
    except Exception as e:
        metrics.add_metric(name="GetModelFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error getting model: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error getting model"})
        }

@app.put("/api/models/<model_id>")
@tracer.capture_method
def update_model(model_id):
    try:
        body = app.current_event.json_body
        
        # Check if model exists
        response = table.get_item(Key={'id': model_id})
        if 'Item' not in response:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Model not found"})
            }
        
        # Build update expression
        update_expr = "SET "
        expr_names = {}
        expr_values = {}
        
        updateable_fields = {
            'name': ('#n', ':name'),
            'model_endpoint': ('#e', ':endpoint'),
            'model_request_headers': ('#h', ':headers'),
            'default_prompt': ('#p', ':prompt')
        }
        
        for field, (expr_name, placeholder) in updateable_fields.items():
            if field in body:
                update_expr += f"{expr_name} = {placeholder}, "
                expr_names[expr_name] = field
                expr_values[placeholder] = body[field]
        
        if len(expr_values) == 0:
            return {
                "statusCode": 400,
                "body": json.dumps({"message": "No valid fields to update"})
            }
        
        # Remove trailing comma and space
        update_expr = update_expr[:-2]
        
        table.update_item(
            Key={'id': model_id},
            UpdateExpression=update_expr,
            ExpressionAttributeNames=expr_names,
            ExpressionAttributeValues=expr_values
        )
        
        metrics.add_metric(name="UpdateModelSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Updated model {model_id}")
        
        # Get and return updated item
        response = table.get_item(Key={'id': model_id})
        return {
            "statusCode": 200,
            "body": json.dumps(response['Item'])
        }
    except Exception as e:
        metrics.add_metric(name="UpdateModelFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error updating model: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error updating model"})
        }

@app.post("/api/models/<model_id>/test-connection")
@tracer.capture_method
def test_model_connection(model_id):
    try:
        # Get model details
        response = table.get_item(Key={'id': model_id})
        model = response.get('Item')
        
        if not model:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Model not found"})
            }
        
        # 检查是否是bedrock endpoint
        bedrock_model_id = None
        if "bedrock-runtime" in model['model_endpoint']:
            # 使用正则表达式提取model id
            pattern = r"/model/([.\w%:-]+)/invoke"  # 修改字符顺序，把 - 放在最后
            match = re.search(pattern, model['model_endpoint'])
            if match:
                bedrock_model_id = unquote(match.group(1))
        
        # Make request to model endpoint
        try:
            modelOutput = None
            modelOutputStatusCode = 200

            if bedrock_model_id:
                # bedrock call
                bedrock_runtime = boto3.client('bedrock-runtime')

                response = bedrock_runtime.invoke_model(
                    modelId=bedrock_model_id,
                    body=model['default_prompt'],
                    contentType="application/json",
                    accept="application/json"
                )

                modelOutput = json.loads(response.get('body').read())
            else:
                # rest call
                # Parse headers string into dictionary
                headers = json.loads(model['model_request_headers'])
                response = requests.post(
                    model['model_endpoint'],
                    headers=headers,
                    json=model['default_prompt'],
                    timeout=30  # 30 second timeout
                )
                response.raise_for_status()
                modelOutput = response.json() if response.headers.get('content-type', '').startswith('application/json') else response.text
                modelOutputStatusCode = response.status_code
            
            metrics.add_metric(name="TestModelConnectionSucceeded", unit=MetricUnit.Count, value=1)
            logger.info(f"Successfully tested connection for model {model_id}")
            
            return {
                "statusCode": 200,
                "body": json.dumps({
                    "message": "Connection test successful",
                    "status_code": modelOutputStatusCode,
                    "response": modelOutput
                })
            }
        except requests.exceptions.RequestException as e:
            metrics.add_metric(name="TestModelConnectionFailed", unit=MetricUnit.Count, value=1)
            logger.error(f"Model connection test failed for {model_id}: {str(e)}")
            
            return {
                "statusCode": 400,
                "body": json.dumps({
                    "message": "Connection test failed",
                    "error": str(e)
                })
            }
            
    except Exception as e:
        metrics.add_metric(name="TestModelConnectionError", unit=MetricUnit.Count, value=1)
        logger.error(f"Error testing model connection: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error testing model connection"})
        }

@app.delete("/api/models/<model_id>")
@tracer.capture_method
def delete_model(model_id):
    try:
        # Check if model exists
        response = table.get_item(Key={'id': model_id})
        if 'Item' not in response:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Model not found"})
            }
        
        table.delete_item(Key={'id': model_id})
        
        metrics.add_metric(name="DeleteModelSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Deleted model {model_id}")
        
        return {
            "statusCode": 204,
            "body": ""
        }
    except Exception as e:
        metrics.add_metric(name="DeleteModelFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error deleting model: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error deleting model"})
        }

@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_REST)
@tracer.capture_lambda_handler
@metrics.log_metrics(capture_cold_start_metric=True)
def lambda_handler(event: dict, context: LambdaContext) -> dict:
    return app.resolve(event, context)
