# ad-insight-hub

## Important Notice

This project/code is provided as a demonstration of functionality only and is not intended for production use. This sample has not undergone the same security reviews and quality checks as AWS production-ready software. It should be used solely for educational and demonstration purposes.

## How to use SAM

### Deploy the sample application

The Serverless Application Model Command Line Interface (SAM CLI) is an extension of the AWS CLI that adds functionality for building and testing Lambda applications. It uses Docker to run your functions in an Amazon Linux environment that matches Lambda. It can also emulate your application's build environment and API.

To use the SAM CLI, you need the following tools.

- SAM CLI - [Install the SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-install.html)
- [Python 3 installed](https://www.python.org/downloads/)
- Docker - [Install Docker community edition](https://hub.docker.com/search/?type=edition&offering=community)

To build and deploy your application for the first time, run the following in your shell:

```bash
sam build --use-container
sam deploy --guided
```

### Cleanup

To delete the sample application that you created, use the AWS CLI. Assuming you used your project name for the stack name, you can run the following:

```bash
sam delete --stack-name "ad-insight-hub"
```

### Resources

See the [AWS SAM developer guide](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/what-is-sam.html) for an introduction to SAM specification, the SAM CLI, and serverless application concepts.

Next, you can use AWS Serverless Application Repository to deploy ready to use Apps that go beyond hello world samples and learn how authors developed their applications: [AWS Serverless Application Repository main page](https://aws.amazon.com/serverless/serverlessrepo/)

## Set up python 3.11 env

```bash
# 如果你使用 pyenv 管理 Python 版本
pyenv install 3.11
pyenv local 3.11

# 或者直接从 python.org 下载安装 Python 3.11

# 删除现有的虚拟环境
deactivate
rm -rf .venv

# 用 Python 3.11 创建新的虚拟环境
python3.11 -m venv .venv

# 激活虚拟环境
source .venv/bin/activate

# 升级基础包
pip install --upgrade pip setuptools wheel

# 安装依赖
pip install -r requirements.txt
pip freeze > requirements.txt
```

## install with SAM

Build and deploy lambda functions and the website.

```bash
# First, deploy the updated SAM template:
sam build # --debug for troubleshooting
sam deploy --guided

# Set up the environment variables:
cd web-app/scripts
./setup-env.sh
cd ..

# Build and deploy the frontend:
npm install -g typescript
npm install --save-dev @testing-library/jest-dom vitest
npm audit fix --force

npm run build
npm run deploy # This will call web-app/deploy.sh to build and copy web-app to s3 bucket
# local debug
npm run dev

# Create a test user in Cognito:
aws cognito-idp admin-create-user \
  --user-pool-id {replace_with_user-pool-id} \
  --username test@example.com \
  --temporary-password gLz1Ux^mvSBfh4O \
  --user-attributes Name=email,Value=test@example.com

# Set a permanent password for the test user:
aws cognito-idp admin-set-user-password \
  --user-pool-id {replace_with_user-pool-id} \
  --username test@example.com \
  --password gLz1Ux^mvSBfh4O \
  --permanent

# batch docker images
aws ecr get-login-password --region us-west-2 | docker login --username AWS --password-stdin {replace_with_aws_account_id}.dkr.ecr.us-west-2.amazonaws.com

cd source/batch/video-labeling/
make build
make push

# for logs
sam logs -n LabelingTaskFunction --stack-name ad-insight-hub --tail
sam logs --stack-name ad-insight-hub --tail --include-traces

# test show .jsonl.out file
python extentions/print_jsonl.py ./{replace_with_output_filename}.jsonl.out --show-images
```

## Appendix

[Nova request schema](https://docs.aws.amazon.com/nova/latest/userguide/complete-request-schema.html)
[Claude request and response](https://docs.aws.amazon.com/bedrock/latest/userguide/model-parameters-anthropic-claude-messages.html#model-parameters-anthropic-claude-messages-request-response)

Bedrock modelIds,

```bash
aws bedrock list-foundation-models --profile bedrock1 --region us-west-2 | grep modelId | grep nova

            "modelId": "amazon.nova-pro-v1:0",
            "modelId": "amazon.nova-lite-v1:0",
            "modelId": "amazon.nova-micro-v1:0",

aws bedrock list-foundation-models --profile bedrock1 --region us-west-2 | grep modelId | grep claude-3-7

            "modelId": "anthropic.claude-3-7-sonnet-20250219-v1:0",
```

Prompt example,

[Nova Pro](https://bedrock-runtime.us-west-2.amazonaws.com/model/us.amazon.nova-pro-v1%3A0/invoke)

```json
{
  "Content-Type": "application/json", 
  "Authorization": "Bearer your_api_token", 
  "Accept": "application/json"
}

{
  "system": [
    {
      "text": "你是一个专门分析交通和城市场景的AI助手，能够通过观察连续图像判断是否存在施工现场和交通堵塞情况。"
    }
  ],
  "messages": [
    {
      "role": "user",
      "content": [
        {
          "text": "Hello Nova!"
        }
      ]
    }
  ],
  "inferenceConfig": {
    "maxTokens": 1024,
    "temperature": 0.2,
    "topP": 0.9
  }
}

{
  "system": [
    {
      "text": "你是一个专门分析交通和城市场景的AI助手，能够通过观察连续图像判断是否存在施工现场和交通堵塞情况。"
    }
  ],
  "messages": [
    {
      "role": "user",
      "content": [
        {
          "text": "分析这些连续的图像帧，它们代表一段视频的内容。请判断这些图像中是否存在以下两种情况:\n\n1. 施工现场 (Construction Site)\n2. 交通堵塞 (Traffic Jam)\n\n对于每一种情况，请提供判断结果(true/false)以及简短的判断依据(30个字以内)。\n\n请按照以下JSON格式输出结果:\n{\n  \"is_construction\": true/false,\n  \"reason_construction\": \"这里是判断施工现场存在与否的依据(30字以内)\",\n  \"is_traffic_jam\": true/false,\n  \"reason_traffic_jam\": \"这里是判断交通堵塞存在与否的依据(30字以内)\"\n}"
        },
       *[{"image": {"format": "jpeg", "source": {"bytes": frame}}} for frame in frames]
      ]
    }
  ],
  "inferenceConfig": {
    "maxTokens": 1024,
    "temperature": 0.2,
    "topP": 0.9
  }
}

{
  "message": "Connection test successful",
  "status_code": 200,
  "response": {
    "output": {
      "message": {
        "content": [
          {
            "text": "Hello! If you have any images or scenarios related to traffic and urban environments, feel free to share them. I can help analyze the presence of construction sites, traffic congestion, and other relevant details. If you have specific images or a scenario in mind, please describe it or upload the images, and I'll get started on the analysis."
          }
        ],
        "role": "assistant"
      }
    },
    "stopReason": "end_turn",
    "usage": {
      "inputTokens": 52,
      "outputTokens": 69,
      "totalTokens": 121,
      "cacheReadInputTokenCount": 0,
      "cacheWriteInputTokenCount": 0
    }
  }
}
```

[Claude 3.5 Sonnet v2](https://bedrock-runtime.us-west-2.amazonaws.com/model/us.anthropic.claude-3-5-sonnet-20241022-v2%3A0/invoke)

```json
{}

{
  "anthropic_version": "bedrock-2023-05-31",
  "max_tokens": 1500,
  "messages": [
      {
          "role": "user",
          "content": [
              {
                "type": "text", 
                "text": "Hi Claude! You are a car driving data annotator. Please analyze the following images."
              }
          ]
      }
  ],
  "temperature": 0.5
}

{
  "anthropic_version": "bedrock-2023-05-31",
  "messages": [
      {
          "role": "user",
          "content": [
            {
              "type": "text", 
              "text": "你是一个汽车自动驾驶数据标注员，将按要求完成下文描述的视频标注任务：\n    请分析前面的系列图片，这些图片是从一个视频中每隔 1.58 秒顺序提取的。\n    请考虑时间顺序和时间间隔，尽可能详细地分析这些图片代表的视频内容，并判断视频中是否存在道路施工场景。\n\n    请严格按照以下 JSON 结构返回分析结果：\n    {\n        \"video_content\": \"用不超过50个中文字符总结视频符合道路施工场景的特征(必须用中文描述, 内容中不要出现双引号, 必要时用单引号代替, 并严格按照JSON字符串规则使用反斜杠对特殊字符进行转义, 如果没做转义我就开除你。)\",\n        \"is_road_construction\": true 或 false  // true 表示存在道路施工场景, false 表示不存在\n    }\n\n    请确保您的回答是有效的 JSON 格式（不在 JSON 前后增加任何字符），可以直接被解析。"
            }
          ],
          *[{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": frame}} for frame in frames]
      }
  ],
  "max_tokens": 1500,
  "temperature": 0.2
}

{
  "message": "Connection test successful",
  "status_code": 200,
  "response": {
    "id": "msg_bdrk_01E1Qs6GZSzMa4akp5Nv1nrG",
    "type": "message",
    "role": "assistant",
    "model": "claude-3-7-sonnet-20250219",
    "content": [
      {
        "type": "text",
        "text": "I'd be happy to help analyze car driving data. However, I don't see any images attached to your message. To provide proper annotation and analysis, I'll need you to upload the images you'd like me to examine.\n\nOnce you share the images, I can help with tasks such as:\n- Identifying road features and conditions\n- Analyzing traffic situations\n- Detecting vehicles, pedestrians, or obstacles\n- Assessing lane markings and road signs\n- Evaluating driving scenarios\n\nPlease upload the images you'd like me to analyze, and I'll provide detailed annotations based on what I observe."
      }
    ],
    "stop_reason": "end_turn",
    "stop_sequence": null,
    "usage": {
      "input_tokens": 25,
      "cache_creation_input_tokens": 0,
      "cache_read_input_tokens": 0,
      "output_tokens": 131
    }
  }
}
```

## Security

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) for more information.

## License

This library is licensed under the MIT-0 License. See the LICENSE file.

