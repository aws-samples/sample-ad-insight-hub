import json
import os
import boto3
import base64

def get_jsonl_content(s3_path):
    """
    Generator function to stream jsonl content from S3
    """
    s3 = boto3.client('s3')
    upload_bucket = os.environ.get('UPLOAD_BUCKET')
    
    # Convert docker path to S3 path
    # e.g. /s3_bucket_1/path/to/file.jsonl.out -> path/to/file.jsonl.out
    s3_key = '/'.join(s3_path.split('/')[2:])
    
    try:
        response = s3.get_object(Bucket=upload_bucket, Key=s3_key)
        for line in response['Body'].iter_lines():
            if not line:
                continue
                
            try:
                json_obj = json.loads(line.decode('utf-8'))
                
                # Extract images from modelInput if present
                images = []
                if 'modelInput' in json_obj and 'messages' in json_obj['modelInput']:
                    for item in json_obj['modelInput']['messages'][0]['content']:
                        if 'type' in item and item['type'] == 'image' and 'source' in item and item['source']['type'] == 'base64':
                            images.append(item['source']['data'])
                        elif 'type' in item and item['type'] == 'image_url' and 'image_url' in item:
                            base64_data = item['image_url']['url'].split(',')[1]
                            images.append(base64_data)
                        elif 'image' in item and 'source' in item['image'] and 'bytes' in item['image']['source']:
                            # 将 base64 数据添加到 images 列表中
                            images.append(item['image']['source']['bytes'])
                
                # Get the model output content
                try:
                    content_text = None
                    try:
                        content_text = json_obj['modelOutput']['content'][0]['text']  # bedrock claude api
                    except (KeyError, IndexError):
                        try:
                            content_text = json_obj['modelOutput']['choices'][0]['message']['content']  # vllm openai compatible api
                        except (KeyError, IndexError):
                            try:
                                content_text = json_obj['modelOutput']['output']['message']['content'][0]['text']  # bedrock nova api
                            except (KeyError, IndexError):
                                if 'error' in json_obj['modelOutput']:
                                    content_text = json_obj['modelOutput']['error']
                                else:
                                    content_text = 'json_viewer_error, NO MATCHED output format, check origin modelOutput for details.'
                    
                    if content_text:
                        # Clean markdown JSON if present
                        import re
                        match = re.match(r'^```json\s*\n(.*)\n```\s*$', content_text, re.DOTALL)
                        if match:
                            content_text = match.group(1).strip()
                        
                        # Parse the content text as JSON
                        content_json = json.loads(content_text)
                        formatted_content = json.dumps(content_json, ensure_ascii=False, indent=2)
                    else:
                        formatted_content = None
                        
                except (json.JSONDecodeError, KeyError, IndexError) as e:
                    formatted_content = f"Error parsing content: {str(e)}"
                
                # Create a copy of json_obj for raw output
                raw_json = json.loads(json.dumps(json_obj))
                
                # Clear base64 data in raw output
                if 'modelInput' in raw_json and 'messages' in raw_json['modelInput']:
                    for item in raw_json['modelInput']['messages'][0]['content']:
                        if 'type' in item and item['type'] == 'image' and 'source' in item and item['source']['type'] == 'base64':
                            item['source']['data'] = '<base64_data>'
                        elif 'type' in item and item['type'] == 'image_url' and 'image_url' in item:
                            item['image_url']['url'] = '<base64_data>'
                        elif 'image' in item and 'source' in item['image'] and 'bytes' in item['image']['source']:
                            item['image']['source']['bytes'] = '<base64_data>'

                # Yield the processed record
                yield {
                    'images': images,
                    'content': formatted_content,
                    'raw': json.dumps(raw_json, ensure_ascii=False, indent=2)
                }
                
            except json.JSONDecodeError as e:
                yield {
                    'error': f"Error decoding JSON: {str(e)}",
                    'raw': line.decode('utf-8')
                }
                
    except Exception as e:
        yield {'error': f"Error reading from S3: {str(e)}"}

def handler(event, context):
    """
    Lambda handler for streaming jsonl content
    """
    try:
        # Get the jsonl file path from the event
        jsonl_path = event['queryStringParameters'].get('path')
        if not jsonl_path:
            return {
                'statusCode': 400,
                'headers': {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': '*'
                },
                'body': json.dumps({'error': 'Missing path parameter'})
            }
        
        # Create response iterator
        def generate_response():
            yield '['  # Start JSON array
            first = True
            for item in get_jsonl_content(jsonl_path):
                if not first:
                    yield ','
                else:
                    first = False
                yield json.dumps(item)
            yield ']'  # End JSON array
        
        # Return streaming response
        return {
            'statusCode': 200,
            'headers': {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            'body': ''.join(generate_response())
        }
        
    except Exception as e:
        return {
            'statusCode': 500,
            'headers': {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            'body': json.dumps({'error': str(e)})
        }
