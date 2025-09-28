import json
import base64
import boto3
import io
import re
import os
from PIL import Image, ImageDraw, ImageFont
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
metrics = Metrics(namespace="NovaDetection")

# Initialize Amazon Bedrock client
bedrock_rt = boto3.client("bedrock-runtime", region_name="us-east-1")
s3_client = boto3.client('s3')

# Get the S3 bucket name from environment variable
UPLOAD_BUCKET = os.environ.get('UPLOAD_BUCKET', 'ad-insight-hub-uploads')

@tracer.capture_method
def safe_json_load(json_string):
    """Parse and clean up JSON response from Nova model"""
    try:
        json_string = re.sub(r"\s", "", json_string)
        json_string = re.sub(r"\(", "[", json_string)
        json_string = re.sub(r"\)", "]", json_string)
        bbox_set = {}
        for b in re.finditer(r"\[\d+,\d+,\d+,\d+\]", json_string):
            if b.group(0) in bbox_set:
                json_string = json_string[:bbox_set[b.group(0)][1]] + "}]"
                break
            bbox_set[b.group(0)] = (b.start(), b.end())
        else:
            if bbox_set:  # Ensure bbox_set is not empty
                json_string = json_string[:bbox_set[b.group(0)][1]] + "}]"
        json_string = re.sub(r"\]\},\]$", "]}]", json_string)
        json_string = re.sub(r"\]\],\[\"", "]},{\"", json_string)
        json_string = re.sub(r"\]\],\[\{\"", "]},{\"", json_string)
        json_string = re.sub(r"\",\[", "\":[", json_string)
        return json.loads(json_string)
    except Exception as e:
        logger.error("Error parsing JSON response", extra={"json_string": json_string}, exc_info=True)
        return []

@tracer.capture_method
def download_image_from_s3(bucket, key):
    """Download image from S3 bucket"""
    try:
        response = s3_client.get_object(Bucket=bucket, Key=key)
        image_data = response['Body'].read()
        logger.debug("Downloaded image from S3", extra={"bucket": bucket, "key": key})
        return Image.open(io.BytesIO(image_data))
    except Exception as e:
        logger.error("Error downloading image from S3", extra={"bucket": bucket, "key": key}, exc_info=True)
        metrics.add_metric(name="S3DownloadFailed", unit=MetricUnit.Count, value=1)
        raise

@tracer.capture_method
def upload_image_to_s3(image, bucket, key):
    """Upload image to S3 bucket"""
    try:
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=90)
        buffer.seek(0)
        s3_client.put_object(
            Bucket=bucket,
            Key=key,
            Body=buffer,
            ContentType='image/jpeg'
        )
        logger.debug("Uploaded image to S3", extra={"bucket": bucket, "key": key})
        
        # Generate a pre-signed URL with 1-hour expiration
        presigned_url = s3_client.generate_presigned_url(
            'get_object',
            Params={
                'Bucket': bucket, 
                'Key': key,
                'ResponseContentType': 'image/jpeg',  # Match actual content type
                'ResponseContentDisposition': 'inline'
            },
            ExpiresIn=3600  # 1 hour in seconds
        )
        logger.debug("Generated pre-signed URL", extra={"url": presigned_url})
        
        # Return both the S3 URI and the pre-signed URL
        return {
            "s3_uri": f"s3://{bucket}/{key}",
            "presigned_url": presigned_url
        }
    except Exception as e:
        logger.error("Error uploading image to S3", extra={"bucket": bucket, "key": key}, exc_info=True)
        metrics.add_metric(name="S3UploadFailed", unit=MetricUnit.Count, value=1)
        raise

@tracer.capture_method
def detect_objects(image_url, categories, model_id, temperature=0.5, max_tokens=1024, image_short_size=480):
    """Detect objects in image using Nova model"""
    try:
        # Parse S3 URL to get bucket and key
        if image_url.startswith('s3://'):
            parts = image_url.replace('s3://', '').split('/')
            bucket = parts[0]
            key = '/'.join(parts[1:])
            logger.debug("Parsed S3 URL", extra={"bucket": bucket, "key": key})
        else:
            # Handle HTTP URLs or other formats if needed
            logger.error("Unsupported URL format", extra={"image_url": image_url})
            metrics.add_metric(name="UnsupportedURLFormat", unit=MetricUnit.Count, value=1)
            raise ValueError("Only S3 URLs are supported")
        
        # Download image from S3
        image_pil = download_image_from_s3(bucket, key)
        width, height = image_pil.size
        logger.debug("Image dimensions", extra={"width": width, "height": height})
        
        # Resize image for processing
        ratio = image_short_size / min(width, height)
        new_width = round(ratio * width)
        new_height = round(ratio * height)
        
        image_pil_resized = image_pil.resize((new_width, new_height), resample=Image.Resampling.LANCZOS)
        buffer = io.BytesIO()
        image_pil_resized.save(buffer, format="webp", quality=90)
        image_data = buffer.getvalue()
        logger.debug("Resized image", extra={"new_width": new_width, "new_height": new_height})
        
        # Construct prompt for Nova model
        category_str = ",".join([f'"{category.lower()}"' for category in categories])
        
        prompts = f"""
Detect bounding box of objects in the image, only detect {category_str} category objects with high confidence, output in a list of bounding box format. If the object not in {category_str}, use "others" instead.
        
Output example:
        
[
    {{"{categories[0].lower().replace(' ', '_')}": [x1, y1, x2, y2]}},
    ...
]
"""
        logger.debug("Constructed prompt", extra={"categories": categories})
        
        prefill="""
[
    {"
""".strip("\n")
        
        # Construct request for Bedrock
        messages = [
            {
                "role": "user",
                "content": [
                    {
                        "image": {
                            "format": 'webp',
                            "source": {
                                "bytes": image_data,
                            }
                        }
                    },
                    {
                        "text": prompts
                    },
                ],
            },
            {
                "role": "assistant",
                "content": [
                    {
                        "text": prefill
                    },
                ],
            }
        ]
        
        # Call Bedrock model
        logger.debug("Calling Bedrock model", extra={"model_id": model_id})
        metrics.add_metric(name="BedrockModelCalled", unit=MetricUnit.Count, value=1)
        response = bedrock_rt.converse(
            modelId=model_id, 
            messages=messages,
            inferenceConfig={
                "temperature": temperature,
                "maxTokens": max_tokens,
            },
        )
        
        output = prefill + response.get('output')["message"]["content"][0]["text"]
        logger.debug("Received model response")
        result = safe_json_load(output)
        
        # Draw bounding boxes on image
        color_list = [
            'blue',
            'green',
            'yellow',
            'red',
            'orange',
            'pink',
            'purple',
        ]
        
        try:
            font = ImageFont.truetype("Arial", size=height // 20)
        except IOError:
            # If Arial font not found, use default font
            font = ImageFont.load_default()
        
        log_output = []
        detections = []
        
        # Create a copy of the original image for drawing
        result_image = image_pil.copy()
        draw = ImageDraw.Draw(result_image)
        
        logger.debug("Processing detection results", extra={"result_count": len(result)})
        
        for idx, item in enumerate(result):
            label = next(iter(item)).strip()
            if label == "others" or label == "other":
                continue
            bbox = item[label]
            x1, y1, x2, y2 = bbox
            
            if x1 >= x2 or y1 >= y2:
                continue
                
            w, h = image_pil.size
            x1 = x1 / 1000 * w
            x2 = x2 / 1000 * w
            y1 = y1 / 1000 * h
            y2 = y2 / 1000 * h
            
            bbox = (x1, y1, x2, y2)
            bbox = list(map(round, bbox))
            
            log_message = f"Detected <{label}> at coordinates {bbox}"
            log_output.append(log_message)
            logger.debug(log_message)
            
            # Add detection to results
            detections.append({
                "label": label,
                "bbox": [bbox[0], bbox[1], bbox[2], bbox[3]]
            })
            
            # Draw bounding box
            color = color_list[idx % len(color_list)]
            draw.rectangle(bbox, outline=color, width=3)
            draw.text((x1 + 4, y1 + 2), label, fill=color, font=font)
        
        # Upload result image to S3
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        result_key = f"bbox_pics/results/{uuid.uuid4()}_{timestamp}.jpg"
        result = upload_image_to_s3(result_image, UPLOAD_BUCKET, result_key)
        
        metrics.add_metric(name="ObjectDetectionSucceeded", unit=MetricUnit.Count, value=1)
        logger.info("Object detection completed", extra={
            "detection_count": len(detections),
            "result_url": result["s3_uri"],
            "presigned_url": result["presigned_url"]
        })
        
        return {
            "imageUrl": result["s3_uri"],
            "presignedUrl": result["presigned_url"],
            "detections": detections,
            "logOutput": log_output
        }
    
    except Exception as e:
        metrics.add_metric(name="ObjectDetectionFailed", unit=MetricUnit.Count, value=1)
        logger.error("Error in detect_objects", exc_info=True)
        raise

@app.post("/api/nova-detection")
@tracer.capture_method
def detect_handler():
    """Handle object detection requests"""
    try:
        # Parse request body
        event = app.current_event.raw_event
        body = json.loads(event['body']) if isinstance(event.get('body'), str) else event.get('body', {})
        
        image_url = body.get('imageUrl')
        categories = body.get('categories', [])
        model_id = body.get('modelId', 'us.amazon.nova-lite-v1:0')
        temperature = body.get('temperature', 0.5)
        max_tokens = body.get('maxTokens', 1024)
        
        logger.info("Processing detection request", extra={
            "image_url": image_url,
            "categories": categories,
            "model_id": model_id,
            "temperature": temperature,
            "max_tokens": max_tokens
        })
        
        if not image_url:
            metrics.add_metric(name="MissingImageUrl", unit=MetricUnit.Count, value=1)
            return {
                'statusCode': 400,
                'body': json.dumps({'error': 'imageUrl is required'})
            }
        
        if not categories:
            metrics.add_metric(name="MissingCategories", unit=MetricUnit.Count, value=1)
            return {
                'statusCode': 400,
                'body': json.dumps({'error': 'categories are required'})
            }
        
        # Detect objects in image
        result = detect_objects(image_url, categories, model_id, temperature, max_tokens)
        
        # Return response
        return {
            'statusCode': 200,
            'body': json.dumps(result)
        }
    
    except Exception as e:
        metrics.add_metric(name="DetectionHandlerFailed", unit=MetricUnit.Count, value=1)
        logger.error("Error in detection handler", exc_info=True)
        error_message = "An error occurred during image processing"
        try:
            error_message = str(e)
        except:
            pass
        
        return {
            'statusCode': 500,
            'body': json.dumps({'error': error_message})
        }

@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_REST)
@tracer.capture_lambda_handler
@metrics.log_metrics(capture_cold_start_metric=True)
def lambda_handler(event: dict, context: LambdaContext) -> dict:
    """Lambda handler function for Nova detection API"""
    return app.resolve(event, context)
