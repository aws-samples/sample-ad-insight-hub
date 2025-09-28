import json
import uuid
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
metrics = Metrics(namespace="Datasets")
dynamodb = boto3.resource('dynamodb')
table = dynamodb.Table('ad_datasets')

@app.get("/api/datasets")
@tracer.capture_method
def list_datasets():
    try:
        response = table.scan()
        datasets = response.get('Items', [])
        
        metrics.add_metric(name="ListDatasetsSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Listed {len(datasets)} datasets")
        
        return {
            "statusCode": 200,
            "body": json.dumps(datasets)
        }
    except Exception as e:
        metrics.add_metric(name="ListDatasetsFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error listing datasets: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error listing datasets"})
        }

@app.post("/api/datasets")
@tracer.capture_method
def create_dataset():
    try:
        body = app.current_event.json_body
        required_fields = ['name', 'description', 's3_prefix']
        
        # Validate required fields
        for field in required_fields:
            if field not in body:
                return {
                    "statusCode": 400,
                    "body": json.dumps({"message": f"Missing required field: {field}"})
                }
        
        # Create dataset item
        dataset_id = str(uuid.uuid4())
        timestamp = datetime.utcnow().isoformat()
        
        item = {
            'id': dataset_id,
            'name': body['name'],
            'description': body['description'],
            's3_prefix': body['s3_prefix'],
            'created_time': timestamp
        }
        
        table.put_item(Item=item)
        
        metrics.add_metric(name="CreateDatasetSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Created dataset {dataset_id}")
        
        return {
            "statusCode": 201,
            "body": json.dumps(item)
        }
    except Exception as e:
        metrics.add_metric(name="CreateDatasetFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error creating dataset: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error creating dataset"})
        }

@app.get("/api/datasets/<dataset_id>")
@tracer.capture_method
def get_dataset(dataset_id):
    try:
        response = table.get_item(Key={'id': dataset_id})
        dataset = response.get('Item')
        
        if not dataset:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Dataset not found"})
            }
        
        metrics.add_metric(name="GetDatasetSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Retrieved dataset {dataset_id}")
        
        return {
            "statusCode": 200,
            "body": json.dumps(dataset)
        }
    except Exception as e:
        metrics.add_metric(name="GetDatasetFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error getting dataset: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error getting dataset"})
        }

@app.put("/api/datasets/<dataset_id>")
@tracer.capture_method
def update_dataset(dataset_id):
    try:
        body = app.current_event.json_body
        
        # Check if dataset exists
        response = table.get_item(Key={'id': dataset_id})
        if 'Item' not in response:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Dataset not found"})
            }
        
        # Build update expression
        update_expr = "SET "
        expr_names = {}
        expr_values = {}
        
        updateable_fields = {
            'name': ('#n', ':name'),
            'description': ('#d', ':desc'),
            's3_prefix': ('#s', ':prefix')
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
            Key={'id': dataset_id},
            UpdateExpression=update_expr,
            ExpressionAttributeNames=expr_names,
            ExpressionAttributeValues=expr_values
        )
        
        metrics.add_metric(name="UpdateDatasetSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Updated dataset {dataset_id}")
        
        # Get and return updated item
        response = table.get_item(Key={'id': dataset_id})
        return {
            "statusCode": 200,
            "body": json.dumps(response['Item'])
        }
    except Exception as e:
        metrics.add_metric(name="UpdateDatasetFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error updating dataset: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error updating dataset"})
        }

@app.delete("/api/datasets/<dataset_id>")
@tracer.capture_method
def delete_dataset(dataset_id):
    try:
        # Check if dataset exists
        response = table.get_item(Key={'id': dataset_id})
        if 'Item' not in response:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Dataset not found"})
            }
        
        table.delete_item(Key={'id': dataset_id})
        
        metrics.add_metric(name="DeleteDatasetSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Deleted dataset {dataset_id}")
        
        return {
            "statusCode": 204,
            "body": ""
        }
    except Exception as e:
        metrics.add_metric(name="DeleteDatasetFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error deleting dataset: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error deleting dataset"})
        }

@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_REST)
@tracer.capture_lambda_handler
@metrics.log_metrics(capture_cold_start_metric=True)
def lambda_handler(event: dict, context: LambdaContext) -> dict:
    return app.resolve(event, context)
