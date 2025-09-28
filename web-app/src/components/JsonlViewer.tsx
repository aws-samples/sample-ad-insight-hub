import { useState, useEffect } from 'react';
import Modal from "@cloudscape-design/components/modal";
import Button from "@cloudscape-design/components/button";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Spinner from "@cloudscape-design/components/spinner";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import { getJsonlContent } from '../api/lambda';

interface JsonlRecord {
  images?: string[];
  content?: string;
  raw: string;
  error?: string;
}

interface JsonlViewerProps {
  visible: boolean;
  onDismiss: () => void;
  outputFile: string;
  videoName: string;
}

export function JsonlViewer({ visible, onDismiss, outputFile, videoName }: JsonlViewerProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<JsonlRecord[]>([]);

  useEffect(() => {
    if (visible) {
      fetchJsonlContent();
    }
  }, [visible, outputFile]);

  const fetchJsonlContent = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await getJsonlContent(outputFile);
      setData(response);
    } catch (err) {
      console.error('Error fetching jsonl content:', err);
      setError('Failed to load jsonl content. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      header={`Labeling Results for ${videoName}`}
      footer={
        <Button onClick={onDismiss}>Close</Button>
      }
      size="max"
    >
      <SpaceBetween size="l">
        {loading ? (
          <Box textAlign="center" padding={{ top: 'xxl', bottom: 'xxl' }}>
            <Spinner size="large" />
            <Box variant="p" color="inherit">Loading jsonl content...</Box>
          </Box>
        ) : error ? (
          <Alert type="error">{error}</Alert>
        ) : (
          data.map((record, index) => (
            <SpaceBetween size="m" key={index}>
              {record.error ? (
                <Alert type="error">{record.error}</Alert>
              ) : (
                <>
                  {record.content && (
                    <Box>
                      <Box variant="h3">Parsed Content:</Box>
                      <pre style={{
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        backgroundColor: "#f8f8f8",
                        padding: "10px",
                        borderRadius: "4px",
                        maxHeight: "300px",
                        overflow: "auto"
                      }}>
                        {record.content}
                      </pre>
                    </Box>
                  )}
                  
                  {record.images && record.images.length > 0 && (
                    <Box>
                      <Box variant="h3">Images:</Box>
                      <SpaceBetween size="xs" direction="horizontal">
                        {record.images.map((base64Data, imgIndex) => (
                          <img
                            key={imgIndex}
                            src={`data:image/jpeg;base64,${base64Data}`}
                            alt={`Frame ${imgIndex + 1}`}
                            style={{
                              maxWidth: '300px',
                              maxHeight: '300px',
                              objectFit: 'contain'
                            }}
                          />
                        ))}
                      </SpaceBetween>
                    </Box>
                  )}
                  
                  <Box>
                    <Box variant="h3">Raw JSON:</Box>
                    <pre style={{
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      backgroundColor: "#f8f8f8",
                      padding: "10px",
                      borderRadius: "4px",
                      maxHeight: "300px",
                      overflow: "auto"
                    }}>
                      {record.raw}
                    </pre>
                  </Box>
                </>
              )}
              {index < data.length - 1 && <hr />}
            </SpaceBetween>
          ))
        )}
      </SpaceBetween>
    </Modal>
  );
}
