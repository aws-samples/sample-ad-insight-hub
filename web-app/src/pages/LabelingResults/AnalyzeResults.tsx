import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Button from "@cloudscape-design/components/button";
import Box from "@cloudscape-design/components/box";
import Alert from "@cloudscape-design/components/alert";
import { JsonlViewer } from "../../components/JsonlViewer";
import Tabs from "@cloudscape-design/components/tabs";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import { getLabelingResultsByTask } from "../../api/lambda";

interface LabelingResult {
  id: string;
  task_id: string;
  video_path: string;
  output_file: string;
  labeling_success: boolean;
  labels: Record<string, any>;
  created_time: string;
}

interface Task {
  id: string;
  name: string;
  type: string;
  task_status: string;
  created_time: string;
  [key: string]: any;
}

interface AnalysisData {
  task: Task;
  results: LabelingResult[];
}

function AnalyzeResults() {
  const { taskId } = useParams<{ taskId: string }>();
  const navigate = useNavigate();
  const [analysisData, setAnalysisData] = useState<AnalysisData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedResult, setSelectedResult] = useState<LabelingResult | null>(null);
  const [jsonlViewerVisible, setJsonlViewerVisible] = useState(false);
  const [labelStats, setLabelStats] = useState<Record<string, { count: number, values: Record<string, number> }>>({});

  // Load labeling results for the task on component mount
  useEffect(() => {
    if (taskId) {
      fetchTaskResults(taskId);
    }
  }, [taskId]);

  // Calculate label statistics when results change
  useEffect(() => {
    if (analysisData?.results) {
      calculateLabelStats(analysisData.results);
    }
  }, [analysisData]);

  const fetchTaskResults = async (id: string) => {
    try {
      setLoading(true);
      setError(null);
      const data = await getLabelingResultsByTask(id);
      setAnalysisData(data);
    } catch (err) {
      setError("Failed to load labeling results. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const calculateLabelStats = (results: LabelingResult[]) => {
    const stats: Record<string, { count: number, values: Record<string, number> }> = {};
    
    // Only process successful results with labels
    const successfulResults = results.filter(r => r.labeling_success && r.labels);
    
    // First pass: collect all non-reason label keys
    successfulResults.forEach(result => {
      if (result.labels) {
        Object.keys(result.labels).forEach(key => {
          // Skip reason_ fields and recordId field
          if (!key.startsWith('reason_') && key !== 'recordId' && !stats[key]) {
            stats[key] = { count: 0, values: {} };
          }
        });
      }
    });
    
    // Second pass: count occurrences of each label and its values
    successfulResults.forEach(result => {
      if (result.labels) {
        Object.entries(result.labels).forEach(([key, value]) => {
          // Skip reason_ fields and recordId field
          if (!key.startsWith('reason_') && key !== 'recordId') {
            stats[key].count++;
          
            // Handle different value types
            const valueStr = typeof value === 'boolean' 
              ? value.toString() 
              : typeof value === 'string' 
                ? value 
                : JSON.stringify(value);
            
            if (!stats[key].values[valueStr]) {
              stats[key].values[valueStr] = 0;
            }
            stats[key].values[valueStr]++;
          }
        });
      }
    });
    
    setLabelStats(stats);
  };

  const handleViewJsonl = (result: LabelingResult) => {
    setSelectedResult(result);
    setJsonlViewerVisible(true);
  };

  const handleBack = () => {
    navigate('/labeling-results');
  };

  const getVideoName = (path: string) => {
    // Extract filename from path
    const parts = path.split('/');
    return parts[parts.length - 1];
  };

  if (loading) {
    return <Box>Loading...</Box>;
  }

  if (error) {
    return (
      <SpaceBetween size="l">
        <Alert type="error">{error}</Alert>
        <Button onClick={handleBack}>Back to Results</Button>
      </SpaceBetween>
    );
  }

  if (!analysisData) {
    return (
      <SpaceBetween size="l">
        <Alert type="error">No data found for this task.</Alert>
        <Button onClick={handleBack}>Back to Results</Button>
      </SpaceBetween>
    );
  }

  const { task, results } = analysisData;

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            description={`Task ID: ${task.id}`}
            actions={
              <Button onClick={handleBack}>Back to Results</Button>
            }
          >
            Labeling Results: {task.name}
          </Header>
        }
      >
        <SpaceBetween size="l">
          <ColumnLayout columns={3} variant="text-grid">
            <div>
              <Box variant="awsui-key-label">Task Type</Box>
              <Box variant="awsui-value-large">{task.type}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Status</Box>
              <Box variant="awsui-value-large">{task.task_status}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Created</Box>
              <Box variant="awsui-value-large">{new Date(task.created_time).toLocaleString()}</Box>
            </div>
          </ColumnLayout>

          <Tabs
            tabs={[
              {
                id: "results",
                label: "Video Results",
                content: (
                  <Table
                    items={results}
                    columnDefinitions={[
                      {
                        id: "video_path",
                        header: "Video",
                        cell: item => getVideoName(item.video_path),
                        sortingField: "video_path"
                      },
                      {
                        id: "labeling_success",
                        header: "Status",
                        cell: item => item.labeling_success ? "Success" : "Failed",
                        sortingField: "labeling_success"
                      },
                      {
                        id: "label_count",
                        header: "Label Count",
                        cell: item => item.labels ? Object.keys(item.labels).length : 0
                      },
                      {
                        id: "created_time",
                        header: "Processed Time",
                        cell: item => new Date(item.created_time).toLocaleString()
                      },
                      {
                        id: "actions",
                        header: "Actions",
                        cell: item => (
                          <Button onClick={() => handleViewJsonl(item)}>
                            Video Results
                          </Button>
                        )
                      }
                    ]}
                    empty={
                      <Box textAlign="center" color="inherit">
                        <b>No results</b>
                        <Box padding={{ bottom: "s" }} variant="p" color="inherit">
                          No labeling results to display.
                        </Box>
                      </Box>
                    }
                    header={
                      <Header counter={`(${results.length})`}>Video Results</Header>
                    }
                  />
                )
              },
              {
                id: "statistics",
                label: "Label Statistics",
                content: (
                  <SpaceBetween size="l">
                    <Header>Label Distribution</Header>
                    
                    {Object.keys(labelStats).length === 0 ? (
                      <Box textAlign="center">No label statistics available</Box>
                    ) : (
                      Object.entries(labelStats).map(([labelKey, stats]) => (
                        <Container
                          key={labelKey}
                          header={<Header>{labelKey} (Found in {stats.count} videos)</Header>}
                        >
                          <Table
                            items={Object.entries(stats.values).map(([value, count]) => ({
                              value,
                              count,
                              percentage: Math.round((count / stats.count) * 100)
                            }))}
                            columnDefinitions={[
                              {
                                id: "value",
                                header: "Value",
                                cell: item => item.value,
                                width: 400
                              },
                              {
                                id: "count",
                                header: "Count",
                                cell: item => item.count
                              },
                              {
                                id: "percentage",
                                header: "Percentage",
                                cell: item => `${item.percentage}%`
                              }
                            ]}
                          />
                        </Container>
                      ))
                    )}
                  </SpaceBetween>
                )
              }
            ]}
          />
        </SpaceBetween>
      </Container>

      {/* JsonlViewer */}
      {selectedResult && (
        <JsonlViewer
          visible={jsonlViewerVisible}
          onDismiss={() => setJsonlViewerVisible(false)}
          outputFile={selectedResult.output_file}
          videoName={getVideoName(selectedResult.video_path)}
        />
      )}
    </SpaceBetween>
  );
}

export default AnalyzeResults;
