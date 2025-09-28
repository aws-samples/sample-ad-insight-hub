# Frame Extraction Service

A service for extracting frames from videos using OpenCV, designed to run on AWS Batch with Graviton2 processors.

## Overview

This service is part of the ad-insight-hub project and is responsible for extracting frames from video files at specified intervals. It's designed to work with S3-mounted video files and can process videos efficiently using AWS Graviton2 processors.

## Features

- Extract frames at configurable intervals
- Resize frames to specified dimensions
- Support for S3-mounted video files
- Prometheus metrics for monitoring
- Structured logging
- Health checks
- Docker containerization
- Comprehensive test suite

## Prerequisites

- Docker
- Python 3.8+
- AWS CLI (for deployment)
- Make (for using the Makefile)

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/ad-insight-hub.git
   cd ad-insight-hub/frame-extraction
   ```

2. Build the Docker image:
   ```bash
   make build
   ```

## Usage

### Local Development

1. Set up a development environment:
   ```bash
   make dev-env
   source venv/bin/activate
   ```

2. Run tests:
   ```bash
   make test
   ```

3. Run with test data:
   ```bash
   make run
   ```

### Docker Usage

Run the container with mounted video data:
```bash
docker run --rm \
  -v /path/to/videos:/data \
  your-repo/frame-extraction:latest \
  --video-path /data/input.mp4 \
  --output-path /data/frames \
  --frame-width 1280 \
  --frame-interval 30
```

### Command Line Arguments

- `--video-path`: Path to input video file (required)
- `--output-path`: Path to output directory for frames (required)
- `--frame-width`: Width to resize frames to (default: 1280)
- `--frame-interval`: Number of frames to skip between extractions (default: 30)
- `--metrics-port`: Port for Prometheus metrics (default: 8080)

## Development

### Running Tests

Run the test suite:
```bash
make test
```

Run tests with coverage:
```bash
make test-coverage
```

### Code Quality

Format code:
```bash
make format
```

Run linting:
```bash
make lint
```

### Available Make Targets

- `build`: Build the Docker image
- `build-test`: Build the test Docker image
- `test`: Run tests in Docker
- `test-coverage`: Run tests with coverage report
- `lint`: Run linting checks
- `format`: Format code
- `run`: Run the service locally
- `clean`: Clean up generated files
- `push`: Push Docker image to registry
- `dev-env`: Set up development environment

## Monitoring

### Prometheus Metrics

The service exposes the following metrics on port 8080:

- `frames_processed_total`: Total number of frames processed
- `videos_processed_total`: Total number of videos processed
- `video_processing_seconds`: Time spent processing video
- `processing_errors_total`: Total number of processing errors

### Health Checks

The service provides a health check endpoint at:
```
http://localhost:8080/health
```

## AWS Deployment

### AWS Batch Configuration

1. Create a job definition:
   - Use the Graviton2 instance types (e.g., c6g, m6g)
   - Mount S3 using Mountpoint for Amazon S3
   - Configure environment variables for AWS region and credentials

2. Create a job queue:
   - Use Fargate compute environment
   - Configure appropriate IAM roles

3. Submit jobs:
   ```bash
   aws batch submit-job \
     --job-name frame-extraction \
     --job-queue your-queue \
     --job-definition your-job-def \
     --container-overrides '{"command": ["--video-path", "/data/input.mp4", "--output-path", "/data/frames"]}'
   ```

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## Support

For support, please open an issue in the GitHub repository.
