import json
import base64
import boto3
import io
import os
import uuid
from datetime import datetime
from aws_lambda_powertools.event_handler import APIGatewayRestResolver
from aws_lambda_powertools.utilities.typing import LambdaContext
from aws_lambda_powertools.logging import correlation_paths
from aws_lambda_powertools import Logger
from aws_lambda_powertools import Tracer
from aws_lambda_powertools import Metrics
from aws_lambda_powertools.metrics import MetricUnit

# Initialize Powertools
app = APIGatewayRestResolver()
tracer = Tracer()
logger = Logger()
metrics = Metrics(namespace="ImageUpload")

# Initialize S3 client
s3_client = boto3.client('s3')

# Get the S3 bucket name from environment variable
UPLOAD_BUCKET = os.environ.get('UPLOAD_BUCKET', 'ad-insight-hub-uploads')

@app.post("/api/upload-image")
@tracer.capture_method
def upload_image():
    """Handle image upload"""
    event = app.current_event.raw_event
    
    # Debug info
    logger.info("Processing upload request", 
                extra={
                    "headers": event.get('headers', {}),
                    "isBase64Encoded": event.get('isBase64Encoded', False)
                })
    try:
        # Check if this is a multipart/form-data request
        content_type = event.get('headers', {}).get('content-type', '')
        if not content_type:
            # Try lowercase header name
            content_type = event.get('headers', {}).get('Content-Type', '')
        
        logger.debug("Content-Type", extra={"content_type": content_type})
        
        if 'multipart/form-data' in content_type:
            # Handle multipart form data
            body = event.get('body', '')
            if not body:
                metrics.add_metric(name="UploadMissingData", unit=MetricUnit.Count, value=1)
                return {
                    'statusCode': 400,
                    'body': json.dumps({'error': 'No file data provided'})
                }
            
            # If body is base64 encoded, decode it
            if event.get('isBase64Encoded', False):
                try:
                    body = base64.b64decode(body)
                    logger.debug("Successfully decoded base64 body")
                except Exception as e:
                    logger.error(f"Error decoding base64", exc_info=True)
                    metrics.add_metric(name="Base64DecodeFailed", unit=MetricUnit.Count, value=1)
                    return {
                        'statusCode': 400,
                        'body': json.dumps({'error': f'Failed to decode base64 data: {str(e)}'})
                    }
            
            # Extract file data from multipart form
            try:
                # Get boundary from content type
                if 'boundary=' in content_type:
                    boundary = content_type.split('boundary=')[1].strip()
                    logger.debug(f"Found boundary", extra={"boundary": boundary})
                    
                    # Convert to bytes if it's a string
                    boundary_bytes = boundary.encode('utf-8') if isinstance(boundary, str) else boundary
                    
                    # Split by boundary
                    parts = body.split(b'--' + boundary_bytes)
                    logger.debug("Multipart data parts", extra={"parts_count": len(parts)})
                    
                    file_data = None
                    file_name = None
                    file_type = None
                    
                    for part in parts:
                        if b'filename=' in part:
                            try:
                                # Extract filename
                                filename_section = part.split(b'filename=')[1]
                                filename_match = filename_section.split(b'\r\n')[0]
                                file_name = filename_match.replace(b'"', b'').decode('utf-8')
                                logger.debug("Found filename", extra={"filename": file_name})
                                
                                # Extract content type
                                if b'Content-Type:' in part:
                                    content_type_section = part.split(b'Content-Type:')[1]
                                    content_type_line = content_type_section.split(b'\r\n')[0].strip()
                                    file_type = content_type_line.decode('utf-8')
                                else:
                                    file_type = 'application/octet-stream'
                                logger.debug("Content type", extra={"content_type": file_type})
                                
                                # Extract file data - find the double newline that separates headers from body
                                if b'\r\n\r\n' in part:
                                    body_part = part.split(b'\r\n\r\n')[1]
                                    # Remove trailing boundary if present
                                    if b'\r\n--' in body_part:
                                        file_data = body_part.split(b'\r\n--')[0]
                                    else:
                                        file_data = body_part
                                    logger.debug("Extracted file data", extra={"data_length": len(file_data)})
                                    break
                            except Exception as e:
                                logger.error(f"Error parsing part", exc_info=True)
                                continue
                else:
                    metrics.add_metric(name="NoBoundaryFound", unit=MetricUnit.Count, value=1)
                    return {
                        'statusCode': 400,
                        'body': json.dumps({'error': 'No boundary found in content-type'})
                    }
            except Exception as e:
                logger.error("Error parsing multipart data", exc_info=True)
                metrics.add_metric(name="MultipartParsingFailed", unit=MetricUnit.Count, value=1)
                return {
                    'statusCode': 400,
                    'body': json.dumps({'error': f'Failed to parse multipart data: {str(e)}'})
                }
            
            if not file_data or not file_name:
                metrics.add_metric(name="FileDataExtractionFailed", unit=MetricUnit.Count, value=1)
                return {
                    'statusCode': 400,
                    'body': json.dumps({'error': 'Could not extract file data'})
                }
        else:
            # Handle direct binary or base64 encoded data
            body = event.get('body', '')
            if not body:
                metrics.add_metric(name="UploadMissingData", unit=MetricUnit.Count, value=1)
                return {
                    'statusCode': 400,
                    'body': json.dumps({'error': 'No file data provided'})
                }
            
            # If body is base64 encoded, decode it
            if event.get('isBase64Encoded', False):
                file_data = base64.b64decode(body)
            else:
                file_data = body.encode('utf-8') if isinstance(body, str) else body
            
            # Use a default filename if none provided
            file_name = event.get('queryStringParameters', {}).get('filename', 'uploaded_image.jpg')
            file_type = event.get('headers', {}).get('content-type', 'image/jpeg')
        
        # Generate a unique filename
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        unique_id = str(uuid.uuid4())
        safe_filename = file_name.replace(' ', '_')
        s3_key = f"bbox_pics/{timestamp}_{unique_id}_{safe_filename}"
        
        # Upload to S3
        s3_client.put_object(
            Bucket=UPLOAD_BUCKET,
            Key=s3_key,
            Body=file_data,
            ContentType=file_type
        )
        
        # Generate S3 URL
        s3_url = f"s3://{UPLOAD_BUCKET}/{s3_key}"
        
        # Generate a pre-signed URL with 1-hour expiration
        presigned_url = s3_client.generate_presigned_url(
            'get_object',
            Params={'Bucket': UPLOAD_BUCKET, 'Key': s3_key},
            ExpiresIn=3600  # 1 hour in seconds
        )
        
        metrics.add_metric(name="UploadSucceeded", unit=MetricUnit.Count, value=1)
        logger.info("File uploaded successfully", extra={
            "s3_url": s3_url,
            "presigned_url": presigned_url
        })
        
        return {
            'statusCode': 200,
            'body': json.dumps({
                'imageUrl': s3_url,
                'presignedUrl': presigned_url,
                'message': 'File uploaded successfully'
            })
        }
    
    except Exception as e:
        metrics.add_metric(name="UploadFailed", unit=MetricUnit.Count, value=1)
        logger.error("Error in upload handler", exc_info=True)
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }

@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_REST)
@tracer.capture_lambda_handler
@metrics.log_metrics(capture_cold_start_metric=True)
def lambda_handler(event: dict, context: LambdaContext) -> dict:
    """Lambda handler function for image upload"""
    return app.resolve(event, context)
