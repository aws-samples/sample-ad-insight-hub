interface EnvConfig {
  awsRegion: string;
  awsAccountId: string;
  cognitoUserPoolId: string;
  cognitoClientId: string;
  dataBucketName: string;
  websiteBucketName: string;
  cloudfrontDomain: string;
  frameExtractionJobQueue: string;
  bedrockInferenceJobQueue: string;
  bedrockModelId: string;
  apiEndpoint: string;
}

export function parseEnvConfig(): EnvConfig {
  return {
    awsRegion: import.meta.env.VITE_AWS_REGION || '',
    awsAccountId: import.meta.env.VITE_AWS_ACCOUNT_ID || '',
    cognitoUserPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID || '',
    cognitoClientId: import.meta.env.VITE_COGNITO_CLIENT_ID || '',
    dataBucketName: import.meta.env.VITE_DATA_BUCKET_NAME || '',
    websiteBucketName: import.meta.env.VITE_WEBSITE_BUCKET_NAME || '',
    cloudfrontDomain: import.meta.env.VITE_CLOUDFRONT_DOMAIN || '',
    frameExtractionJobQueue: import.meta.env.VITE_FRAME_EXTRACTION_JOB_QUEUE || '',
    bedrockInferenceJobQueue: import.meta.env.VITE_BEDROCK_INFERENCE_JOB_QUEUE || '',
    bedrockModelId: import.meta.env.VITE_BEDROCK_MODEL_ID || '',
    apiEndpoint: import.meta.env.VITE_API_ENDPOINT || '',
  };
}

export function validateEnvConfig(config: EnvConfig): void {
  const requiredEnvVars = [
    ['AWS_REGION', config.awsRegion],
    ['AWS_ACCOUNT_ID', config.awsAccountId],
    ['COGNITO_USER_POOL_ID', config.cognitoUserPoolId],
    ['COGNITO_CLIENT_ID', config.cognitoClientId],
    ['DATA_BUCKET_NAME', config.dataBucketName],
    ['WEBSITE_BUCKET_NAME', config.websiteBucketName],
    ['CLOUDFRONT_DOMAIN', config.cloudfrontDomain],
    ['FRAME_EXTRACTION_JOB_QUEUE', config.frameExtractionJobQueue],
    ['BEDROCK_INFERENCE_JOB_QUEUE', config.bedrockInferenceJobQueue],
    ['BEDROCK_MODEL_ID', config.bedrockModelId],
    ['API_ENDPOINT', config.apiEndpoint],
  ];

  const missingEnvVars = requiredEnvVars
    .filter(([_, value]) => !value)
    .map(([name]) => `VITE_${name}`);

  if (missingEnvVars.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missingEnvVars.join(', ')}`
    );
  }
}
