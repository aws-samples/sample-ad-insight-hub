import json
import uuid
from datetime import datetime
from decimal import Decimal
import boto3
from aws_lambda_powertools.event_handler import APIGatewayRestResolver
from aws_lambda_powertools.utilities.typing import LambdaContext
from aws_lambda_powertools.logging import correlation_paths
from aws_lambda_powertools import Logger
from aws_lambda_powertools import Tracer
from aws_lambda_powertools import Metrics
from aws_lambda_powertools.metrics import MetricUnit
from labeling_results import save_labeling_results, get_labeling_results, get_labeling_results_by_task
from jsonl_viewer import handler as jsonl_viewer_handler

app = APIGatewayRestResolver()
tracer = Tracer()
logger = Logger()
metrics = Metrics(namespace="LabelingTasks")
# Custom JSON encoder to handle Decimal types
class DecimalEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, Decimal):
            return float(obj)
        return super(DecimalEncoder, self).default(obj)

dynamodb = boto3.resource('dynamodb')
table = dynamodb.Table('ad_labeling_tasks')

@app.get("/api/tasks")
@tracer.capture_method
def list_tasks():
    try:
        response = table.scan()
        tasks = response.get('Items', [])
        
        metrics.add_metric(name="ListTasksSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Listed {len(tasks)} tasks")
        
        return {
            "statusCode": 200,
            "body": json.dumps(tasks, cls=DecimalEncoder)
        }
    except Exception as e:
        metrics.add_metric(name="ListTasksFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error listing tasks: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error listing tasks"})
        }

@app.get("/api/tasks/by-dataset/<dataset_id>")
@tracer.capture_method
def list_tasks_by_dataset(dataset_id):
    try:
        response = table.query(
            IndexName='DatasetIdIndex',
            KeyConditionExpression='dataset_id = :dataset_id',
            ExpressionAttributeValues={
                ':dataset_id': dataset_id
            }
        )
        tasks = response.get('Items', [])
        
        metrics.add_metric(name="ListTasksByDatasetSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Listed {len(tasks)} tasks for dataset {dataset_id}")
        
        return {
            "statusCode": 200,
            "body": json.dumps(tasks, cls=DecimalEncoder)
        }
    except Exception as e:
        metrics.add_metric(name="ListTasksByDatasetFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error listing tasks by dataset: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error listing tasks by dataset"})
        }

@app.post("/api/tasks")
@tracer.capture_method
def create_task():
    try:
        body = app.current_event.json_body
        required_fields = [
            'name', 'type', 'dataset_id', 'frame_width', 'frame_interval',
            'model_id', 'task_prompt', 'inputs_s3_prefix',
            'outputs_s3_prefix'
        ]
        
        # Validate required fields
        for field in required_fields:
            if field not in body:
                return {
                    "statusCode": 400,
                    "body": json.dumps({"message": f"Missing required field: {field}"})
                }
        
        # Create task item
        task_id = str(uuid.uuid4())
        timestamp = datetime.utcnow().isoformat()
        
        item = {
            'id': task_id,
            'name': body['name'],
            'type': body['type'],
            'dataset_id': body['dataset_id'],
            'frame_width': body['frame_width'],
            'frame_interval': body['frame_interval'],
            'model_id': body['model_id'],
            'task_prompt': body['task_prompt'],
            'inputs_s3_prefix': body['inputs_s3_prefix'],
            'outputs_s3_prefix': body['outputs_s3_prefix'],
            'task_status': 'CREATED',
            'created_time': timestamp,
            'video_total': 0,
            'video_succeed': 0,
            'video_failed': 0
        }
        
        table.put_item(Item=item)
        
        metrics.add_metric(name="CreateTaskSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Created task {task_id}")
        
        return {
            "statusCode": 201,
            "body": json.dumps(item, cls=DecimalEncoder)
        }
    except Exception as e:
        metrics.add_metric(name="CreateTaskFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error creating task: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error creating task"})
        }

@app.get("/api/tasks/<task_id>")
@tracer.capture_method
def get_task(task_id):
    try:
        response = table.get_item(Key={'id': task_id})
        task = response.get('Item')

        # logger.info("Retrieved task data in labeling task get task", extra={"task": task})
        
        if not task:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Task not found"})
            }
        
        metrics.add_metric(name="GetTaskSucceeded", unit=MetricUnit.Count, value=1)
        
        return {
            "statusCode": 200,
            "body": json.dumps(task, cls=DecimalEncoder)
        }
    except Exception as e:
        metrics.add_metric(name="GetTaskFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error getting task: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error getting task"})
        }

@app.put("/api/tasks/<task_id>")
@tracer.capture_method
def update_task(task_id):
    try:
        body = app.current_event.json_body
        
        # Check if task exists
        response = table.get_item(Key={'id': task_id})
        if 'Item' not in response:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Task not found"})
            }
        
        # Build update expression
        update_expr = "SET "
        expr_names = {}
        expr_values = {}
        
        updateable_fields = {
            'name': '#n',
            'type': '#t',
            'frame_width': '#fw',
            'frame_interval': '#fi',
            'model_id': '#m',
            'task_prompt': '#tp',
            'inputs_s3_prefix': '#ip',
            'outputs_s3_prefix': '#op',
            'task_status': '#ts',
            'video_total': '#vt',
            'video_succeed': '#vs',
            'video_failed': '#vf'
        }
        
        for field, expr_name in updateable_fields.items():
            if field in body:
                # Use full field name instead of first character to avoid conflicts
                update_expr += f"{expr_name} = :_{field}, "
                expr_names[expr_name] = field
                expr_values[f":_{field}"] = body[field]
        
        if len(expr_values) == 0:
            return {
                "statusCode": 400,
                "body": json.dumps({"message": "No valid fields to update"})
            }
        
        # Remove trailing comma and space
        update_expr = update_expr[:-2]
        
        table.update_item(
            Key={'id': task_id},
            UpdateExpression=update_expr,
            ExpressionAttributeNames=expr_names,
            ExpressionAttributeValues=expr_values
        )
        
        metrics.add_metric(name="UpdateTaskSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Updated task {task_id}")
        
        # Get and return updated item
        response = table.get_item(Key={'id': task_id})
        return {
            "statusCode": 200,
            "body": json.dumps(response['Item'], cls=DecimalEncoder)
        }
    except Exception as e:
        metrics.add_metric(name="UpdateTaskFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error updating task: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error updating task"})
        }

@app.post("/api/tasks/<task_id>/increment-video-process")
@tracer.capture_method
def increment_video_process_count(task_id):
    try:
        body = app.current_event.json_body
        if 'isSuccess' not in body:
            return {
                "statusCode": 400,
                "body": json.dumps({"message": "Missing required field: isSuccess"})
            }
        
        is_success = body['isSuccess']
        
        # Extract additional fields for saving labeling results
        video_path = body.get('video_path')
        output_file = body.get('output_file')
        labels = body.get('labels', {})
        
        # Save labeling results if all required fields are present
        if video_path and output_file is not None:
            try:
                save_labeling_results(
                    task_id=task_id,
                    video_path=video_path,
                    output_file=output_file,
                    labeling_success=is_success,
                    labels=labels
                )
                logger.info(
                    "Saved labeling results to ad_labeling_tasks_results",
                    task_id=task_id,
                    video_path=video_path
                )
            except Exception as e:
                logger.error(
                    "Error saving labeling results",
                    task_id=task_id,
                    video_path=video_path,
                    error=str(e)
                )
                # Continue processing even if saving results fails
        
        # Get current task to check video_total
        response = table.get_item(Key={'id': task_id})
        if 'Item' not in response:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Task not found"})
            }
        
        task = response['Item']
        
        # Prepare update expression
        update_expr = "ADD "
        update_expr += "video_succeed :inc, " if is_success else "video_failed :inc, "
        update_expr = update_expr[:-2]  # Remove trailing comma and space
        
        # First update: increment the counter
        try:
            response = table.update_item(
                Key={'id': task_id},
                UpdateExpression=update_expr,
                ExpressionAttributeValues={
                    ':inc': 1
                },
                ReturnValues='ALL_NEW'
            )
            
            updated_task = response['Attributes']
            
            # Check if we need to update task status
            if updated_task['video_succeed'] + updated_task['video_failed'] == updated_task['video_total']:
                # Second update: set task status to JOB_DONE
                table.update_item(
                    Key={'id': task_id},
                    UpdateExpression='SET task_status = :status',
                    ExpressionAttributeValues={
                        ':status': 'JOB_DONE'
                    }
                )
                updated_task['task_status'] = 'JOB_DONE'
            
            metrics.add_metric(name="IncrementVideoProcessSucceeded", unit=MetricUnit.Count, value=1)
            logger.info(f"Incremented video process count for task {task_id}")
            
            return {
                "statusCode": 200,
                "body": json.dumps(updated_task, cls=DecimalEncoder)
            }
            
        except Exception as e:
            metrics.add_metric(name="IncrementVideoProcessFailed", unit=MetricUnit.Count, value=1)
            logger.error(f"Error incrementing video process count: {str(e)}")
            return {
                "statusCode": 500,
                "body": json.dumps({"message": "Error incrementing video process count"})
            }
            
    except Exception as e:
        metrics.add_metric(name="IncrementVideoProcessFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error processing increment request: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error processing increment request"})
        }

@app.delete("/api/tasks/<task_id>")
@tracer.capture_method
def delete_task(task_id):
    try:
        # Check if task exists
        response = table.get_item(Key={'id': task_id})
        if 'Item' not in response:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Task not found"})
            }
        
        table.delete_item(Key={'id': task_id})
        
        metrics.add_metric(name="DeleteTaskSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Deleted task {task_id}")
        
        return {
            "statusCode": 204,
            "body": ""
        }
    except Exception as e:
        metrics.add_metric(name="DeleteTaskFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error deleting task: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error deleting task"})
        }

@app.get("/api/labeling-results")
@tracer.capture_method
def list_labeling_results():
    try:
        results = get_labeling_results()
        
        # Get task names for each task_id
        for result in results:
            task_id = result.get('task_id')
            try:
                response = table.get_item(Key={'id': task_id})
                task = response.get('Item')
                if task:
                    result['task_name'] = task.get('name', 'Unknown Task')
            except Exception:
                result['task_name'] = 'Unknown Task'
        
        metrics.add_metric(name="ListLabelingResultsSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Listed {len(results)} labeling result groups")
        
        return {
            "statusCode": 200,
            "body": json.dumps(results, cls=DecimalEncoder)
        }
    except Exception as e:
        metrics.add_metric(name="ListLabelingResultsFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error listing labeling results: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error listing labeling results"})
        }

@app.get("/api/labeling-results/<task_id>")
@tracer.capture_method
def get_task_labeling_results(task_id):
    try:
        # Get task details
        task_response = table.get_item(Key={'id': task_id})
        task = task_response.get('Item')
        if not task:
            return {
                "statusCode": 404,
                "body": json.dumps({"message": "Task not found"})
            }
        
        # Get labeling results for the task
        results = get_labeling_results_by_task(task_id)
        
        response_data = {
            "task": task,
            "results": results
        }
        
        metrics.add_metric(name="GetTaskLabelingResultsSucceeded", unit=MetricUnit.Count, value=1)
        logger.info(f"Retrieved {len(results)} labeling results for task {task_id}")
        
        return {
            "statusCode": 200,
            "body": json.dumps(response_data, cls=DecimalEncoder)
        }
    except Exception as e:
        metrics.add_metric(name="GetTaskLabelingResultsFailed", unit=MetricUnit.Count, value=1)
        logger.error(f"Error getting labeling results for task: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error getting labeling results for task"})
        }

@app.get("/api/labeling-task/jsonl-viewer")
@tracer.capture_method
def get_jsonl_content():
    try:
        # Pass the request through to the jsonl viewer handler
        result = jsonl_viewer_handler(app.current_event.raw_event, None)
        return result
    except Exception as e:
        logger.error(f"Error getting jsonl content: {str(e)}")
        return {
            "statusCode": 500,
            "body": json.dumps({"message": "Error getting jsonl content"})
        }

@tracer.capture_lambda_handler
@metrics.log_metrics(capture_cold_start_metric=True)
def lambda_handler(event: dict, context: LambdaContext) -> dict:
    return app.resolve(event, context)
