import { useState, useRef, useEffect } from 'react';
import Container from "@cloudscape-design/components/container";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Header from "@cloudscape-design/components/header";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Button from "@cloudscape-design/components/button";
import Box from "@cloudscape-design/components/box";
import Alert from "@cloudscape-design/components/alert";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import FileUpload from "@cloudscape-design/components/file-upload";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Spinner from "@cloudscape-design/components/spinner";
import { useApp } from '../../context/AppContext';

interface DetectionResult {
  imageUrl: string;
  presignedUrl: string;
  detections: Array<{
    label: string;
    bbox: [number, number, number, number];
  }>;
  logOutput: string[] | string;
}

function NovaDemo() {
  const { } = useApp();
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [categories, setCategories] = useState<string>("bottle");
  const [modelChoice, setModelChoice] = useState<string>("us.amazon.nova-lite-v1:0");
  const [temperature, setTemperature] = useState<string>("0.5");
  const [maxTokens, setMaxTokens] = useState<string>("1024");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [logOutput, setLogOutput] = useState<string>("");
  const [canvasLoading, setCanvasLoading] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Handle file upload
  const handleFileChange = (event: { detail: { value: File[] } }) => {
    const files = event.detail.value;
    if (files && files.length > 0) {
      const file = files[0];
      setImageFile(file);
      
      // Create preview
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) {
          setImagePreview(e.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    } else {
      setImageFile(null);
      setImagePreview(null);
    }
  };

  // Upload image to S3 via Lambda function
  const uploadImage = async (file: File): Promise<{imageUrl: string, presignedUrl?: string}> => {
    try {
      // Create a FormData object to send the file
      const formData = new FormData();
      formData.append('file', file);
      
      // Call the upload Lambda function
      const response = await fetch('/api/upload-image', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          // Do not set Content-Type header, let the browser set it with the boundary
        },
        body: formData
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error("Upload error response:", errorText);
        throw new Error(`Upload failed with status ${response.status}`);
      }
      
      const result = await response.json();
      // result['body'] 是一个JSON字符串，需要转换为Object然后再取imageUrl和presignedUrl
      const resultBody = JSON.parse(result['body']);

      return {
        imageUrl: resultBody.imageUrl,
        presignedUrl: resultBody.presignedUrl
      };
    } catch (err) {
      console.error("Error uploading image:", err);
      throw new Error(`Failed to upload image: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // Call Lambda function for object detection
  const detectObjects = async () => {
    if (!imageFile) {
      setError("Please upload an image first");
      return;
    }

    setIsLoading(true);
    setError("");
    setLogOutput("");
    
    try {
      // Upload image to S3
      const uploadResult = await uploadImage(imageFile);
      
      // Call Lambda function to process the image with Bedrock
      const response = await fetch('/api/nova-detection', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          imageUrl: uploadResult.imageUrl,
          categories: categories.split(',').map(cat => cat.trim()),
          modelId: modelChoice,
          temperature: parseFloat(temperature),
          maxTokens: parseInt(maxTokens, 10)
        })
      });
      
      if (!response.ok) {
        throw new Error(`API request failed with status ${response.status}`);
      }

      const result = await response.json();
      console.log("nova-detection result:", result);
      
      // Check if the response contains an error
      if (result.statusCode === 500) {
        try {
          // Log the entire result for debugging
          console.log("Error result:", result);
          
          // Parse the error body
          const errorBody = JSON.parse(result.body);
          console.log("Parsed error body:", errorBody);
          
          if (errorBody && errorBody.error) {
            // Set error directly instead of throwing
            setError(`Bedrock API Error: ${errorBody.error}`);
            setIsLoading(false);
            return; // Exit the function early
          } else {
            setError("Server error occurred with no details provided");
            setIsLoading(false);
            return; // Exit the function early
          }
        } catch (parseError) {
          console.error("Error parsing error response:", parseError);
          setError("Server error occurred (parsing error)");
          setIsLoading(false);
          return; // Exit the function early
        }
      }
      
      // result['body'] 是一个JSON字符串，需要转换为Object然后再取imageUrl和presignedUrl
      const resultBody: DetectionResult = JSON.parse(result['body']);
      console.log("Parsed result body:", resultBody);
      
      // const result: DetectionResult = await response.json();
      
      // Display result image
      setResultImage(resultBody.imageUrl);
      
      // Store presigned URL
      setPresignedUrl(resultBody.presignedUrl);
      
      // Set log output
      if (Array.isArray(resultBody.logOutput)) {
        setLogOutput(resultBody.logOutput.join('\n'));
      } else if (typeof resultBody.logOutput === 'string') {
        setLogOutput(resultBody.logOutput);
      }
      
      // Store detection results
      if (resultBody.detections) {
        setDetectionResults(resultBody.detections);
      } else {
        setDetectionResults([]);
        console.error("No detections found in response");
      }
      
      // Set canvas loading state
      setCanvasLoading(true);
      
      // The drawing will be handled by useEffect when resultImage changes
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  };

  // Store presigned URL
  const [presignedUrl, setPresignedUrl] = useState<string | null>(null);

  // Store detection results
  const [detectionResults, setDetectionResults] = useState<Array<{label: string, bbox: [number, number, number, number]}>>([]);

  // Use effect to draw bounding boxes when detection results are available
  useEffect(() => {
    if (imagePreview && canvasLoading) {
      try {
        // Wait a bit to ensure canvas is rendered
        setTimeout(() => {
          // Use imagePreview as the base image instead of presignedUrl
          if (imagePreview) {
            if (detectionResults && detectionResults.length > 0) {
              drawBoundingBoxes(imagePreview, detectionResults);
            } else {
              // If no detections, just display the image without bounding boxes
              const canvas = canvasRef.current;
              if (canvas) {
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  const img = new Image();
                  img.crossOrigin = "anonymous";
                  img.onload = () => {
                    canvas.width = img.width;
                    canvas.height = img.height;
                    ctx.drawImage(img, 0, 0);
                  };
                  img.src = imagePreview;
                }
              }
              console.log("No detections to draw");
            }
            setCanvasLoading(false);
          } else {
            console.error("No image preview available");
            setError("Failed to load base image: No image preview available");
          }
        }, 500);
      } catch (err) {
        console.error("Error parsing detection results:", err);
        setCanvasLoading(false);
      }
    }
  }, [resultImage, detectionResults, imagePreview]);

  // Draw bounding boxes on canvas
  const drawBoundingBoxes = (imageSrc: string, detections: Array<{label: string, bbox: [number, number, number, number]}>) => {
    try {
      const canvas = canvasRef.current;
      if (!canvas) {
        console.error("Canvas reference not found");
        return;
      }
      
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        console.error("Could not get canvas context");
        return;
      }
      
      console.log("Loading image from source:", imageSrc);
      
      const img = new Image();
      
      // Set crossOrigin to handle CORS issues
      img.crossOrigin = "anonymous";
      
      // Add error handler
      img.onerror = (err) => {
        console.error("Error loading image:", err);
        setError("Failed to load result image. Check console for details.");
      };
      
      img.onload = () => {
        try {
          console.log("Image loaded successfully, dimensions:", img.width, "x", img.height);
          // Set canvas dimensions to match image
          canvas.width = img.width;
          canvas.height = img.height;
          
          // Draw image
          ctx.drawImage(img, 0, 0);
          
          // Draw bounding boxes
          const colors = ['blue', 'green', 'yellow', 'red', 'orange', 'pink', 'purple'];
          
          detections.forEach((detection, idx) => {
            const { label, bbox } = detection;
            const [x1, y1, x2, y2] = bbox;
            
            // Use coordinates directly as they are already in pixel values from the backend
            const actualX1 = x1;
            const actualY1 = y1;
            const actualX2 = x2;
            const actualY2 = y2;
            
            // Draw rectangle
            ctx.strokeStyle = colors[idx % colors.length];
            ctx.lineWidth = 2;
            ctx.strokeRect(actualX1, actualY1, actualX2 - actualX1, actualY2 - actualY1);
            
            // Draw label
            ctx.fillStyle = colors[idx % colors.length];
            ctx.font = '16px Arial';
            ctx.fillText(label, actualX1 + 4, actualY1 + 16);
          });
        } catch (drawErr) {
          console.error("Error drawing on canvas:", drawErr);
          setError("Failed to draw on canvas. Check console for details.");
        }
      };
      
      img.src = imageSrc;
    } catch (err) {
      console.error("Error in drawBoundingBoxes:", err);
      setError("Failed to set up canvas drawing. Check console for details.");
    }
  };

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h1"
            description="Detect objects in images using Amazon Bedrock Nova models"
          >
            Nova Bounding Box Detection Demo
          </Header>
        }
      >
        <SpaceBetween size="l">
          <ColumnLayout columns={2} variant="text-grid">
            <SpaceBetween size="m">
              <FormField
                label="Upload Image"
                description="Select an image to analyze"
              >
                <FileUpload
                  onChange={handleFileChange}
                  value={imageFile ? [imageFile] : []}
                  constraintText="Image files only (JPG, PNG, etc.)"
                  accept="image/*"
                  i18nStrings={{
                    uploadButtonText: () => "Choose file",
                    dropzoneText: () => "Drop file here",
                    removeFileAriaLabel: e => `Remove file ${e + 1}`,
                    limitShowFewer: "Show fewer files",
                    limitShowMore: "Show more files",
                    errorIconAriaLabel: "Error"
                  }}
                />
              </FormField>

              <FormField
                label="Detection Categories"
                description="Enter object categories to detect (comma separated)"
              >
                <Input
                  value={categories}
                  onChange={({ detail }) => setCategories(detail.value)}
                  placeholder="e.g., car, dog, cat"
                />
              </FormField>

              <FormField
                label="Model Selection"
                description="Choose which Nova model to use"
              >
                <RadioGroup
                  value={modelChoice}
                  onChange={({ detail }) => setModelChoice(detail.value)}
                  items={[
                    { value: "us.amazon.nova-lite-v1:0", label: "Nova Lite" },
                    { value: "us.amazon.nova-pro-v1:0", label: "Nova Pro" }
                  ]}
                />
              </FormField>

              <FormField
                label="Temperature"
                description="Controls randomness in model output (0.0-1.0)"
              >
                <Input
                  value={temperature}
                  onChange={({ detail }) => setTemperature(detail.value)}
                  type="number"
                />
              </FormField>

              <FormField
                label="Max Tokens"
                description="Maximum number of tokens to generate"
              >
                <Input
                  value={maxTokens}
                  onChange={({ detail }) => setMaxTokens(detail.value)}
                  type="number"
                />
              </FormField>

              <Button
                variant="primary"
                onClick={detectObjects}
                disabled={!imageFile || isLoading}
                loading={isLoading}
              >
                Detect Objects
              </Button>

              {error && (
                <Alert type="error">
                  {error}
                </Alert>
              )}
            </SpaceBetween>

            <SpaceBetween size="m">
              {imagePreview && (
                <Box>
                  <h3>Preview</h3>
                  <img 
                    src={imagePreview} 
                    alt="Preview" 
                    style={{ maxWidth: '100%', maxHeight: '300px' }} 
                  />
                </Box>
              )}
              
              {isLoading && (
                <Box textAlign="center">
                  <Spinner size="large" />
                  <Box variant="p">Processing image...</Box>
                </Box>
              )}
              
              {resultImage && !isLoading && (
                <Box>
                  <h3>Detection Result</h3>
                  <div style={{ position: 'relative' }}>
                    <canvas 
                      ref={canvasRef}
                      style={{ maxWidth: '100%', maxHeight: '400px', display: 'block' }} 
                    />
                    {/* Overlay spinner while image is loading */}
                    {canvasLoading && (
                      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>
                        <Spinner size="normal" />
                        <Box variant="p">Loading canvas...</Box>
                      </div>
                    )}
                  </div>
                  
                  {/* Fallback direct image display */}
                  <Box padding={{ top: 'l' }}>
                    <h4>Direct Image (Fallback)</h4>
                    <img 
                      src={presignedUrl || ''} 
                      alt="Detection Result" 
                      style={{ maxWidth: '100%', maxHeight: '400px' }} 
                      crossOrigin="anonymous"
                      onError={() => {
                        console.error("Error loading result image directly");
                        setError("Failed to load result image directly. Check console for details.");
                      }}
                    />
                  </Box>
                </Box>
              )}
              
              {logOutput && (
                <Box>
                  <h3>Detection Log</h3>
                  <Box variant="pre">
                    {logOutput}
                  </Box>
                </Box>
              )}
            </SpaceBetween>
          </ColumnLayout>
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  );
}

export default NovaDemo;
