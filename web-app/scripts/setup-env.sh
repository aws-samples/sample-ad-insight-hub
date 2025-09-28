#!/bin/bash

# Get default stack name from samconfig.toml
STACK_NAME=$(grep -A1 "\[default.deploy.parameters\]" ../../samconfig.toml | grep "stack_name" | cut -d'"' -f2)

# Get outputs from CloudFormation
USER_POOL_ID=$(aws cloudformation describe-stacks --stack-name $STACK_NAME --query 'Stacks[0].Outputs[?OutputKey==`UserPoolId`].OutputValue' --output text)
USER_POOL_CLIENT_ID=$(aws cloudformation describe-stacks --stack-name $STACK_NAME --query 'Stacks[0].Outputs[?OutputKey==`UserPoolClientId`].OutputValue' --output text)
REGION=$(aws configure get region)

# Create .env file
cat > ../.env << EOF
VITE_USER_POOL_ID=$USER_POOL_ID
VITE_USER_POOL_CLIENT_ID=$USER_POOL_CLIENT_ID
VITE_AWS_REGION=$REGION
EOF

echo "Environment variables have been set up in .env file"
