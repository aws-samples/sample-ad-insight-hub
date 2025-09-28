import json
import argparse
from pygments import highlight
from pygments.lexers import JsonLexer
from pygments.formatters import TerminalFormatter
import re
import threading
from flask import Flask, render_template_string, Response, request
import webbrowser
import time

app = Flask(__name__)

image_data = []
processing_complete = False

HTML_TEMPLATE = """
<!DOCTYPE html>
<html>
<head>
    <title>Image Viewer</title>
    <style>
        body { font-family: Arial, sans-serif; }
        .file-path { background-color: #f0f0f0; padding: 10px; margin-bottom: 20px; font-weight: bold; }
        .image-container { margin-bottom: 20px; border-bottom: 1px solid #ccc; padding-bottom: 20px; }
        img { max-width: 100%; height: auto; }
        pre { white-space: pre-wrap; word-wrap: break-word; }
    </style>
</head>
<body>
    <div class="file-path">File: {{ file_path }}</div>
    <div id="content"></div>
    <script>
        var eventSource = new EventSource("/stream");
        eventSource.onmessage = function(event) {
            var data = JSON.parse(event.data);
            if (data.complete) {
                eventSource.close();
                return;
            }
            var container = document.createElement('div');
            container.className = 'image-container';
            container.innerHTML = '<h2>Record ID: ' + data.record_id + '</h2>';
            if (data.formatted_content) {
                container.innerHTML += '<pre>' + data.formatted_content + '</pre>';
            }
            if (data.images && data.images.length > 0) {
                data.images.forEach(function(image) {
                    container.innerHTML += '<img src="data:image/jpeg;base64,' + image + '" alt="Image">';
                });
            }
            document.getElementById('content').appendChild(container);
        };
    </script>
</body>
</html>
"""

@app.route('/')
def index():
    file_path = request.args.get('file_path', 'Unknown file')
    return render_template_string(HTML_TEMPLATE, file_path=file_path)

@app.route('/stream')
def stream():
    def generate():
        for record in image_data:
            yield f"data: {json.dumps(record)}\n\n"
            time.sleep(0.1)  # 小延迟，避免过快发送
        while not processing_complete:
            time.sleep(0.5)
        yield "data: " + json.dumps({"complete": True}) + "\n\n"
    return Response(generate(), mimetype='text/event-stream')

def run_flask():
    app.run(port=5001, threaded=True)

def extract_images(json_obj):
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

    return images

def truncate_model_input(json_obj, max_length=200):
    if 'modelInput' in json_obj:
        model_input_str = json.dumps(json_obj['modelInput'])
        if len(model_input_str) > max_length:
            truncated_str = model_input_str[:max_length] + '...'
            json_obj['modelInput'] = truncated_str
    return json_obj

def clean_markdown_json(text):
    # 检查是否是 Markdown 格式的 JSON 文本块
    match = re.match(r'^```json\s*\n(.*)\n```\s*$', text, re.DOTALL)
    if match:
        # 如果是，只返回文本块中间的内容
        return match.group(1).strip()
    return text

def get_content_text(json_obj):

    if 'error' in json_obj['modelOutput']:
        raise KeyError(f"error found in modelOutput, {json_obj['modelOutput']['error']}")

    try:
        return json_obj['modelOutput']['content'][0]['text'] # bedrock claude api
    except (KeyError, IndexError):
        try:
            return json_obj['modelOutput']['choices'][0]['message']['content'] # vllm openai compatible api
        except (KeyError, IndexError):
            try:
                return json_obj['modelOutput']['output']['message']['content'][0]['text'] # bedrock nova api
            except (KeyError, IndexError):
                raise KeyError("Unable to find content_text in the expected paths")

def print_file(file, show_images):
    global processing_complete

    for line_number, line in enumerate(file, 1):
        try:
            # Parse the JSON object
            json_obj = json.loads(line.strip())

            if show_images:
                # 提取图片并添加到image_data
                images = extract_images(json_obj)
                if images:
                    record_id = json_obj.get('recordId', f'Line {line_number}')
                    record_data = {'record_id': record_id, 'images': images}

            # Truncate modelInput if necessary
            json_obj = truncate_model_input(json_obj)
            
            # Convert the JSON object back to a formatted string
            formatted_json = json.dumps(json_obj, ensure_ascii=False, indent=2)
            
            # Highlight the JSON for better readability
            highlighted_json = highlight(formatted_json, JsonLexer(), TerminalFormatter())
            
            print(f"\n--- Line {line_number} ---")
            print(highlighted_json)

            # Print the specific part of the JSON object
            try:
                content_text = get_content_text(json_obj)
                # print(f"content_text `{content_text}`")

                # 清理可能的 Markdown JSON 文本块
                cleaned_content_text = clean_markdown_json(content_text)
                # print(f"cleaned_content_text `{cleaned_content_text}`")

                content_json = json.loads(cleaned_content_text)
                formatted_content = json.dumps(content_json, ensure_ascii=False, indent=2)

                if show_images:
                    record_data['formatted_content'] = formatted_content
                    image_data.append(record_data)

                highlighted_content = highlight(formatted_content, JsonLexer(), TerminalFormatter())
                
                print("\nContent Text (formatted):")
                print(highlighted_content)

                if('video_content' in content_json):
                    print("\nvideo_content:")
                    print(content_json['video_content'])

            except (KeyError, IndexError, json.JSONDecodeError) as e:
                print(f"\nError extracting or parsing content text: {e}")
                if show_images:
                    record_data['formatted_content'] = f"Error: {e}"
                    image_data.append(record_data)
            
        except json.JSONDecodeError as e:
            print(f"Error decoding JSON on line {line_number}: {e}")
    
    processing_complete = True

def print_jsonl(file_path, show_images):
    try:
        with open(file_path, 'r', encoding='utf-8') as file:
            print_file(file, show_images)
    except UnicodeDecodeError:
        # If UTF-8 fails, try UTF-16
        with open(file_path, 'r', encoding='utf-16') as file:
            print_file(file, show_images)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Print JSONL file contents in a formatted, human-readable way")
    parser.add_argument("file_path", help="Path to the JSONL file to be printed")
    parser.add_argument("--show-images", action="store_true", help="Open browser to show images")
    args = parser.parse_args()

    if args.show_images:
        # 启动 Flask 服务器
        threading.Thread(target=run_flask, daemon=True).start()

        # 等待Flask服务器启动
        time.sleep(2)

        # 打开浏览器
        webbrowser.open(f'http://localhost:5001?file_path={args.file_path}')

    # 处理 JSONL 文件
    print_jsonl(args.file_path, args.show_images)

    if args.show_images:
        print("\nProcessing complete. You can close the browser window manually.")
        input("Press Enter to exit...")
    else:
        print("\nProcessing complete.")
