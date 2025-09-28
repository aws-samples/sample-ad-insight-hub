import json
import re
import boto3
from urllib.parse import unquote

def build_model_input_with_frames(prompt: str, frames):
    """
    构建模型输入，替换图像占位符为实际的图像数据。

    :param prompt: 包含 type_openai 或 type_claude 子串的字符串
    :param frames: 包含 base64 编码图像字符串的数组
    :return: 作为 JSON 对象的模型输入请求
    """
    # 定义正则表达式来匹配 type_openai 和 type_claude 字符串
    pattern_openai = r'\*\[{"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{frame}"}} for frame in frames\]'
    pattern_claude = r'\*\[{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": frame}} for frame in frames\]'
    pattern_nova = r'\*\[{"image": {"format": "jpeg", "source": {"bytes": frame}}} for frame in frames\]'

    # 检查并替换匹配的字符串
    if re.search(pattern_openai, prompt):
        prompt = re.sub(pattern_openai, '{"__tobe_replaced__": ""}', prompt)
        replace_type = 'openai'
    elif re.search(pattern_claude, prompt):
        prompt = re.sub(pattern_claude, '{"__tobe_replaced__": ""}', prompt)
        replace_type = 'claude'
    elif re.search(pattern_nova, prompt):
        prompt = re.sub(pattern_nova, '{"__tobe_replaced__": ""}', prompt)
        replace_type = 'nova'
    else:
        raise ValueError("No valid image placeholder found in the prompt")

    # 将修改后的字符串加载为 JSON 对象
    try:
        model_request = json.loads(prompt)
    except json.JSONDecodeError:
        raise ValueError("Invalid JSON format in the prompt after replacement")

    # 递归函数来查找和替换 __tobe_replaced__ 节点
    def replace_node(obj):
        if isinstance(obj, dict):
            if "__tobe_replaced__" in obj:
                if replace_type == 'claude':
                    return [{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": frame}} for frame in frames]
                elif replace_type == 'nova':
                    return [{"image": {"format": "jpeg", "source": {"bytes": frame}}} for frame in frames]
                else:  # openai
                    return [{"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{frame}"}} for frame in frames]
            return {k: replace_node(v) for k, v in obj.items()}
        elif isinstance(obj, list):
            new_list = []
            for item in obj:
                result = replace_node(item)
                if isinstance(result, list):
                    new_list.extend(result)
                else:
                    new_list.append(result)
            return new_list
        else:
            return obj

    # 执行替换
    model_request = replace_node(model_request)

    return model_request

def extract_bedrock_model_id(endpoint_url: str) -> str:
    # 检查是否是bedrock endpoint
    if "bedrock-runtime" in endpoint_url:
        # 使用正则表达式提取model id
        pattern = r"/model/([.\w%:-]+)/invoke"  # 修改字符顺序，把 - 放在最后
        match = re.search(pattern, endpoint_url)
        if match:
            return unquote(match.group(1))
    return None

def bedrock_invoke_model(model_id, request_data):
    """
    调用Bedrock模型的方法

    :param model_id: 模型ID
    :param request_data: 请求数据
    :return: 模型输出
    """

    # 从环境变量获取认证信息
    # session = boto3.Session(
    #     aws_access_key_id=os.environ.get('AWS_ACCESS_KEY_ID'),
    #     aws_secret_access_key=os.environ.get('AWS_SECRET_ACCESS_KEY'),
    #     region_name=os.environ.get('AWS_REGION')
    # )
    # bedrock_runtime = session.client('bedrock-runtime')
    bedrock_runtime = boto3.client('bedrock-runtime')

    response = bedrock_runtime.invoke_model(
        modelId=model_id,
        body=json.dumps(request_data),
        contentType="application/json",
        accept="application/json"
    )

    modelOutput = json.loads(response.get('body').read())
    
    return modelOutput

def clean_markdown_json(text):
    match = re.search(r'({.*})', text, re.DOTALL)
    if match:
        return match.group(1)
    return text

def extract_and_format_model_output(json_obj: dict) -> str:
    """
    从JSON对象中提取并格式化模型输出内容
    
    Args:
        json_obj (dict): 包含模型输出的JSON对象
        
    Returns:
        str: 格式化后的内容或错误信息
        
    Example:
        >>> json_str = '{"modelOutput": {"content": [{"text": "..."}]}}'
        >>> json_obj = json.loads(json_str)
        >>> formatted_content = extract_and_format_model_output(json_obj)
    """
    try:
        # 检查是否存在modelOutput
        if 'modelOutput' not in json_obj:
            raise ValueError("No modelOutput found.")
        
        # 检查是否存在recordId
        if 'recordId' not in json_obj:
            raise ValueError("No recordId found.")
            
        # 提取content_text
        if 'content' in json_obj['modelOutput']:
            content_text = json_obj['modelOutput']['content'][0]['text'] # bedrock claude api
        elif 'output' in json_obj['modelOutput']:
            content_text = json_obj['modelOutput']['output']['message']['content'][0]['text'] # bedrock nova api
        elif 'choices' in json_obj['modelOutput']:
            content_text = json_obj['modelOutput']['choices'][0]['message']['content'] # openai api
        else:
            content_text = '{"context_text_error": "No matched output format."}' # not found
        
        # 清理可能的 Markdown JSON 文本块
        cleaned_content_text = clean_markdown_json(content_text)
        
        # 解析并格式化 JSON
        content_json = json.loads(cleaned_content_text)
        content_json['recordId'] = json_obj['recordId']

        return json.dumps(content_json, ensure_ascii=False, indent=2)
        
    except Exception as e:
        error_message = f"Error parsing content: {str(e)}"
        
        # 添加原始内容到错误信息中
        if 'modelOutput' in json_obj:
            error_message += f"\n\nOriginal content: {json.dumps(json_obj['modelOutput'], ensure_ascii=False, indent=2)}"
        else:
            error_message += "\n\nNo modelOutput found."
            
        return error_message