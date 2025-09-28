import json
import boto3
from datetime import datetime
from decimal import Decimal
from aws_lambda_powertools import Logger
from boto3.dynamodb.conditions import Key

logger = Logger()

# Initialize DynamoDB client
dynamodb = boto3.resource('dynamodb')
results_table = dynamodb.Table('ad_labeling_tasks_results')

# Custom JSON encoder to handle Decimal types
class DecimalEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, Decimal):
            return float(obj)
        return super(DecimalEncoder, self).default(obj)

def save_labeling_results(task_id, video_path, output_file, labeling_success, labels):
    """
    Save labeling results to the ad_labeling_tasks_results table.
    
    Args:
        task_id (str): The ID of the labeling task
        video_path (str): Path to the video file
        output_file (str): Path to the output file containing labeling results
        labeling_success (bool): Whether labeling was successful
        labels (dict): Dictionary containing labeling results
        
    Returns:
        dict: The saved item
    """
    try:
        # Create a new item for the results table
        timestamp = datetime.utcnow().isoformat()
        
        item = {
            'id': f"{task_id}_{video_path.replace('/', '_')}",
            'task_id': task_id,
            'video_path': video_path,
            'output_file': output_file,
            'labeling_success': labeling_success,
            'labels': labels if isinstance(labels, dict) else {},
            'created_time': timestamp
        }
        
        # Save to DynamoDB
        results_table.put_item(Item=item)
        
        logger.info(
            "Saved labeling results",
            task_id=task_id,
            video_path=video_path,
            labeling_success=labeling_success
        )
        
        return item
    except Exception as e:
        logger.error(
            "Error saving labeling results",
            task_id=task_id,
            video_path=video_path,
            error=str(e)
        )
        raise e

def get_labeling_results():
    """
    Get all labeling results from the ad_labeling_tasks_results table.
    
    Returns:
        list: List of labeling results
    """
    try:
        response = results_table.scan()
        results = response.get('Items', [])
        
        # Group results by task_id
        grouped_results = {}
        for result in results:
            task_id = result.get('task_id')
            if task_id not in grouped_results:
                grouped_results[task_id] = {
                    'task_id': task_id,
                    'total_videos': 0,
                    'successful_videos': 0,
                    'failed_videos': 0,
                    'sample_labels': None
                }
            
            grouped_results[task_id]['total_videos'] += 1
            if result.get('labeling_success'):
                grouped_results[task_id]['successful_videos'] += 1
                # Store a sample of labels for display
                if not grouped_results[task_id]['sample_labels'] and result.get('labels'):
                    grouped_results[task_id]['sample_labels'] = result.get('labels')
            else:
                grouped_results[task_id]['failed_videos'] += 1
        
        return list(grouped_results.values())
        
    except Exception as e:
        logger.error("Error getting labeling results", error=str(e))
        raise e

def get_labeling_results_by_task(task_id):
    """
    Get labeling results for a specific task.
    
    Args:
        task_id (str): The ID of the labeling task
        
    Returns:
        list: List of labeling results for the task
    """
    try:
        # Create a secondary index on task_id for more efficient queries
        response = results_table.scan(
            FilterExpression=Key('task_id').eq(task_id)
        )
        results = response.get('Items', [])
        
        logger.info(
            "Retrieved labeling results for task",
            task_id=task_id,
            count=len(results)
        )
        
        return results
    except Exception as e:
        logger.error(
            "Error getting labeling results for task",
            task_id=task_id,
            error=str(e)
        )
        raise e
