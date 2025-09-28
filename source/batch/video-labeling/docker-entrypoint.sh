#!/bin/bash
set -e

# Mount S3 bucket
mount-s3 --allow-other --allow-delete $S3_BUCKET /s3_bucket_1

# Execute the original command
exec python3.11 video_labeling.py "$@"
