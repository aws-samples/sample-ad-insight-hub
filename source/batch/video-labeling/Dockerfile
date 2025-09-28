# Use Ubuntu base image specifically for amd64
FROM --platform=linux/amd64 ubuntu:22.04

# Avoid prompts from apt
ENV DEBIAN_FRONTEND=noninteractive

# Install system dependencies and Mountpoint for S3
RUN apt-get update && \
    apt-get install -y software-properties-common && \
    add-apt-repository ppa:deadsnakes/ppa && \
    apt-get update && \
    apt-get install -y \
    python3.11 \
    python3.11-distutils \
    python3.11-dev \
    ffmpeg \
    curl \
    fuse \
    libfuse2 && \
    curl https://bootstrap.pypa.io/get-pip.py -o get-pip.py && \
    python3.11 get-pip.py && \
    rm get-pip.py && \
    curl -O https://s3.amazonaws.com/mountpoint-s3-release/latest/x86_64/mount-s3.deb && \
    apt-get install -y ./mount-s3.deb || (apt-get update && apt-get install -f -y) && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/* && \
    rm -f mount-s3.deb

# Set working directory
WORKDIR /app

# Copy requirements files
COPY requirements.txt .

# Install Python dependencies
RUN python3.11 -m pip install --no-cache-dir -r requirements.txt

# Copy source code
COPY src/ .

# Create mount point directory
RUN mkdir -p /s3_bucket_1

# Set environment variables
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    AWS_DEFAULT_REGION=us-west-2

# Copy and set up entrypoint script
COPY docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# Set the entrypoint
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

# Default command (can be overridden)
CMD ["--help"]

# Add required capabilities for FUSE mounting
ENV CAP_ADD=SYS_ADMIN

# Labels
LABEL maintainer="Your Name <your.email@example.com>" \
      version="1.0.0" \
      description="Frame extraction service for video labeling application" \
      org.opencontainers.image.source="https://github.com/yourusername/ad-insight-hub"

# Add FUSE device support
RUN echo "user_allow_other" >> /etc/fuse.conf

# Set capabilities for FUSE
ENV SYS_ADMIN_CAPABILITIES=true

# Set up volume for temporary storage
VOLUME ["/tmp"]

# Configure AWS SDK retry behavior
ENV AWS_MAX_ATTEMPTS=5 \
    AWS_RETRY_MODE=adaptive

# Ensure proper permissions for mount point
RUN chmod 777 /s3_bucket_1
