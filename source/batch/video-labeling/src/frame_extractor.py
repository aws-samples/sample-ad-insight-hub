"""
Frame extractor module for video processing.
"""

import os
import cv2
import structlog

logger = structlog.get_logger()

class FrameExtractor:
    """Handles frame extraction from videos."""
    
    def __init__(self, config, metrics, video_path: str, local_frame_cache_path: str):
        self.config = config
        self.metrics = metrics
        self.video_path = video_path
        self.local_frame_cache_path = local_frame_cache_path
        self.cap = None
        self.frame_count = 0
        self.extracted_count = 0

    def setup(self) -> bool:
        """Initialize video capture and create output directory."""
        try:
            self.cap = cv2.VideoCapture(self.video_path)
            if not self.cap.isOpened():
                error_msg = f"Failed to open video file: {self.video_path}"
                logger.error(error_msg)
                self.metrics.set_extraction_error(error_msg)
                return False

            self.frame_count = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
            fps = self.cap.get(cv2.CAP_PROP_FPS)
            
            logger.info(
                "Video loaded",
                video_path=self.video_path,
                frame_count=self.frame_count,
                fps=fps
            )
            
            self.metrics.start_video(self.video_path)
            os.makedirs(self.local_frame_cache_path, exist_ok=True)
            return True
        except Exception as e:
            error_msg = f"Setup failed: {str(e)}"
            logger.error(error_msg)
            self.metrics.set_extraction_error(error_msg)
            return False

    def process(self) -> bool:
        """Extract frames from video at specified time intervals."""
        if not self.cap:
            error_msg = "Video capture not initialized"
            logger.error(error_msg)
            self.metrics.set_extraction_error(error_msg)
            return False

        try:
            current_time = 0
            next_extraction_time = 0
            frame_number = 0

            while True:
                ret, frame = self.cap.read()
                if not ret:
                    break

                # Get current frame timestamp in seconds
                current_time = self.cap.get(cv2.CAP_PROP_POS_MSEC) / 1000.0

                if current_time >= next_extraction_time:
                    # Resize frame
                    height = int(frame.shape[0] * (self.config.frame_width / frame.shape[1]))
                    frame = cv2.resize(frame, (self.config.frame_width, height))

                    # Save frame using frame number for consistent naming
                    output_file = os.path.join(
                        self.local_frame_cache_path,
                        f"frame_{frame_number:06d}.jpg"
                    )
                    cv2.imwrite(output_file, frame)
                    
                    self.extracted_count += 1
                    self.metrics.increment_frames()
                    
                    # Set next extraction time
                    next_extraction_time = current_time + self.config.frame_interval

                frame_number += 1

            logger.info(
                "Video processing completed",
                frames_extracted=self.extracted_count,
                total_frames=self.frame_count
            )
            return True

        except Exception as e:
            error_msg = f"Processing failed: {str(e)}"
            logger.error(error_msg)
            self.metrics.set_extraction_error(error_msg)
            return False

        finally:
            if self.cap:
                self.cap.release()

    def cleanup(self):
        """Release resources."""
        if self.cap:
            self.cap.release()
