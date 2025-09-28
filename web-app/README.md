# Ad Insight Hub Web Application

A React-based web application for video labeling using Vision-Language Models (VLM). This application is part of the Ad Insight Hub project, which processes video content, extracts frames, and uses VLM to generate structured annotations.

## Features

- User authentication with Amazon Cognito
- Dataset management
- Model configuration
- Labeling task execution and monitoring
- GraphQL API integration
- Material-UI components
- TypeScript support
- Vite build system

## Prerequisites

- Node.js (v18 or later)
- npm or yarn
- AWS account with appropriate permissions
- AWS CLI configured with your credentials

## Environment Setup

1. Copy the environment template:
   ```bash
   cp .env.template .env
   ```

2. Fill in the required environment variables:
   ```env
   VITE_API_URL=your_api_url
   VITE_COGNITO_USER_POOL_ID=your_user_pool_id
   VITE_COGNITO_USER_POOL_CLIENT_ID=your_client_id
   VITE_COGNITO_IDENTITY_POOL_ID=your_identity_pool_id
   VITE_GRAPHQL_API_ENDPOINT=your_graphql_endpoint
   VITE_DATASET_TABLE=your_dataset_table
   VITE_MODEL_TABLE=your_model_table
   VITE_LABELING_TASK_TABLE=your_labeling_task_table
   VITE_VIDEO_BUCKET=your_video_bucket
   VITE_FRAMES_BUCKET=your_frames_bucket
   VITE_RESULTS_BUCKET=your_results_bucket
   ```

## Installation

1. Install dependencies:
   ```bash
   npm install
   # or
   yarn install
   ```

2. Start the development server:
   ```bash
   npm run dev
   # or
   yarn dev
   ```

3. Build for production:
   ```bash
   npm run build
   # or
   yarn build
   ```

## Project Structure

```
web-app/
├── src/
│   ├── api/          # API client and hooks
│   ├── components/   # Reusable components
│   ├── config/       # Configuration files
│   ├── constants/    # Constants and enums
│   ├── context/      # React context providers
│   ├── hooks/        # Custom React hooks
│   ├── pages/        # Page components
│   ├── types/        # TypeScript type definitions
│   ├── App.tsx       # Root component
│   └── main.tsx      # Entry point
├── public/           # Static assets
└── index.html        # HTML template
```

## Development

### Code Style

The project uses ESLint and Prettier for code formatting and linting:

```bash
# Run linter
npm run lint
# or
yarn lint

# Fix linting issues
npm run lint:fix
# or
yarn lint:fix

# Format code
npm run format
# or
yarn format
```

### Testing

```bash
# Run tests
npm run test
# or
yarn test

# Run tests in watch mode
npm run test:watch
# or
yarn test:watch
```

## Deployment

1. Build the application:
   ```bash
   npm run build
   # or
   yarn build
   ```

2. The built files will be in the `dist` directory, ready to be deployed to your hosting service (e.g., AWS S3 + CloudFront).

## AWS Integration

The application integrates with several AWS services:

- **Amazon Cognito**: User authentication and authorization
- **AWS AppSync**: GraphQL API
- **Amazon DynamoDB**: Data storage
- **Amazon S3**: File storage
- **AWS Lambda**: Backend functions
- **AWS Batch**: Video processing
- **Amazon Bedrock**: VLM inference

## Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## License

This project is licensed under the MIT License - see the LICENSE file for details.
