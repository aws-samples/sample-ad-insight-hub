import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Button from "@cloudscape-design/components/button";
import Box from "@cloudscape-design/components/box";
import Alert from "@cloudscape-design/components/alert";
import Modal from "@cloudscape-design/components/modal";
import { listLabelingResults } from "../../api/lambda";

interface LabelingResult {
  task_id: string;
  task_name: string;
  total_videos: number;
  successful_videos: number;
  failed_videos: number;
  sample_labels: Record<string, any> | null;
}

function LabelingResults() {
  const navigate = useNavigate();
  const [results, setResults] = useState<LabelingResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedResult, setSelectedResult] = useState<LabelingResult | null>(null);
  const [previewModalVisible, setPreviewModalVisible] = useState(false);

  // Load labeling results on component mount
  useEffect(() => {
    fetchLabelingResults();
  }, []);

  const fetchLabelingResults = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await listLabelingResults();
      setResults(data || []);
    } catch (err) {
      setError("Failed to load labeling results. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = (taskId: string) => {
    navigate(`/labeling-results/${taskId}`);
  };

  const handlePreviewLabels = (result: LabelingResult) => {
    setSelectedResult(result);
    setPreviewModalVisible(true);
  };

  return (
    <SpaceBetween size="l">
      {error && <Alert type="error">{error}</Alert>}
      
      <Container
        header={
          <Header
            variant="h2"
            description="View and analyze labeling results from completed tasks"
          >
            Labeling Results
          </Header>
        }
      >
        <Table
          items={results}
          columnDefinitions={[
            {
              id: "task_name",
              header: "Task Name",
              cell: item => item.task_name || "Unknown Task",
              sortingField: "task_name"
            },
            {
              id: "task_id",
              header: "Task ID",
              cell: item => item.task_id,
              sortingField: "task_id"
            },
            {
              id: "total_videos",
              header: "Total Videos",
              cell: item => item.total_videos,
              sortingField: "total_videos"
            },
            {
              id: "successful_videos",
              header: "Successful",
              cell: item => item.successful_videos,
              sortingField: "successful_videos"
            },
            {
              id: "failed_videos",
              header: "Failed",
              cell: item => item.failed_videos,
              sortingField: "failed_videos"
            },
            {
              id: "actions",
              header: "Actions",
              cell: item => (
                <SpaceBetween direction="horizontal" size="xs">
                  {item.sample_labels && (
                    <Button onClick={() => handlePreviewLabels(item)}>
                      Preview Labels
                    </Button>
                  )}
                  <Button variant="primary" onClick={() => handleAnalyze(item.task_id)}>
                    Analyze
                  </Button>
                </SpaceBetween>
              )
            }
          ]}
          loading={loading}
          loadingText="Loading labeling results"
          empty={
            <Box textAlign="center" color="inherit">
              <b>No labeling results</b>
              <Box padding={{ bottom: "s" }} variant="p" color="inherit">
                No labeling results to display.
              </Box>
            </Box>
          }
          header={
            <Header counter={`(${results.length})`}>Labeling Results</Header>
          }
        />
      </Container>

      {/* Preview Labels Modal */}
      <Modal
        visible={previewModalVisible}
        onDismiss={() => setPreviewModalVisible(false)}
        header="Sample Labels Preview"
        footer={
          <Button onClick={() => setPreviewModalVisible(false)}>Close</Button>
        }
        size="large"
      >
        <SpaceBetween size="l">
          <Box variant="h3">
            Task: {selectedResult?.task_name || "Unknown Task"}
          </Box>
          <Box>
            <pre style={{ 
              whiteSpace: "pre-wrap", 
              wordBreak: "break-word",
              backgroundColor: "#f8f8f8",
              padding: "10px",
              borderRadius: "4px",
              maxHeight: "400px",
              overflow: "auto"
            }}>
              {selectedResult?.sample_labels 
                ? JSON.stringify(selectedResult.sample_labels, null, 2) 
                : "No sample labels available"}
            </pre>
          </Box>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  );
}

export default LabelingResults;
