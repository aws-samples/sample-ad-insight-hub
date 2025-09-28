#!/bin/bash

# Build the frontend
npm run build

# Get the website bucket name from CloudFormation outputs
STACK_NAME=$(aws cloudformation describe-stacks --query 'Stacks[?contains(StackName, `ad-insight-hub`)].StackName' --output text)
WEBSITE_BUCKET=$(aws cloudformation describe-stacks --stack-name $STACK_NAME --query 'Stacks[0].Outputs[?OutputKey==`WebsiteBucketName`].OutputValue' --output text)

if [ -z "$WEBSITE_BUCKET" ]; then
    echo "Error: Could not find website bucket name in CloudFormation outputs"
    exit 1
fi

# Deploy the frontend build to S3
echo "Deploying frontend to S3 bucket: $WEBSITE_BUCKET"
aws s3 sync dist/ s3://$WEBSITE_BUCKET

# Get CloudFront distribution ID from CloudFormation outputs
CLOUDFRONT_ID=$(aws cloudformation describe-stacks --stack-name $STACK_NAME --query 'Stacks[0].Outputs[?OutputKey==`CloudFrontDistributionId`].OutputValue' --output text)

if [ ! -z "$CLOUDFRONT_ID" ]; then
    echo "Invalidating CloudFront cache for distribution: $CLOUDFRONT_ID"
    aws cloudfront create-invalidation --distribution-id $CLOUDFRONT_ID --paths "/*"
else
    echo "Warning: Could not find CloudFront distribution ID in CloudFormation outputs"
fi

echo "Frontend deployment complete"
