import Container from "@cloudscape-design/components/container";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Box from "@cloudscape-design/components/box";
import Alert from "@cloudscape-design/components/alert";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import { useState } from 'react';
import FrameExtractionDialog, { FrameExtractionParams } from '../../components/FrameExtractionDialog';
import {
  callHelloEndpoint,
  listDatasets,
  createDataset,
  listModels,
  createModel,
  testModelConnection,
  listTasks,
  createTask,
  listTasksByDataset,
  startFrameExtractionJob
} from '../../api/lambda';
import { useApp } from '../../context/AppContext';

function Home() {
  const { user } = useApp();
  const [response, setResponse] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isFrameExtractionDialogOpen, setIsFrameExtractionDialogOpen] = useState(false);

  const handleTestLambda = async () => {
    try {
      setError('');
      const result = await callHelloEndpoint();
      setResponse(JSON.stringify(result, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to call lambda function');
    }
  };

  const handleListDatasets = async () => {
    try {
      setError('');
      const result = await listDatasets();
      if (Array.isArray(result)) {
        setResponse(JSON.stringify(result, null, 2));
      } else {
        setError('Unexpected response format');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list datasets');
    }
  };

  const handleCreateDataset = async () => {
    try {
      setError('');
      const data = {
        name: "Test Dataset",
        description: "A test dataset created via API",
        s3_prefix: "adas_labeling_task1/"
      };
      const result = await createDataset(data);
      if (result && typeof result === 'object' && 'id' in result) {
        setResponse(JSON.stringify(result, null, 2));
      } else {
        setError('Unexpected response format');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create dataset');
    }
  };

  const handleListModels = async () => {
    try {
      setError('');
      const result = await listModels();
      if (Array.isArray(result)) {
        setResponse(JSON.stringify(result, null, 2));
      } else {
        setError('Unexpected response format');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list models');
    }
  };

  const handleCreateModel = async () => {
    try {
      setError('');
      const data = {
        name: "Test Model",
        model_endpoint: "https://bedrock-runtime.us-west-2.amazonaws.com/model/us.anthropic.claude-3-5-sonnet-20241022-v2%3A0/invoke",
        model_request_headers: '{ "Content-Type": "application/json", "Authorization": "Bearer your_api_token" }',
        default_prompt: "Analyze the following video frame:"
      };
      const result = await createModel(data);
      if (result && typeof result === 'object' && 'id' in result) {
        setResponse(JSON.stringify(result, null, 2));
      } else {
        setError('Unexpected response format');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create model');
    }
  };

  const handleTestModelConnection = async () => {
    try {
      setError('');
      const models = await listModels();
      
      if (!models?.length) {
        throw new Error('Please create a model first');
      }

      const result = await testModelConnection(models[0].id);
      setResponse(JSON.stringify(result, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to test model connection');
    }
  };

  const handleListTasks = async () => {
    try {
      setError('');
      const result = await listTasks();
      if (Array.isArray(result)) {
        setResponse(JSON.stringify(result, null, 2));
      } else {
        setError('Unexpected response format');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list tasks');
    }
  };

  const handleCreateTask = async () => {
    try {
      setError('');
      const datasets = await listDatasets();
      const models = await listModels();
      
      if (!datasets?.length || !models?.length) {
        throw new Error('Please create a dataset and model first');
      }

      const data = {
        name: "Test Task",
        type: "video_analysis",
        dataset_id: datasets[0].id,
        frame_width: 1920,
        frame_interval: 30,
        model_id: models[0].id,
        task_prompt: "Analyze each frame for the following aspects...",
        inputs_s3_prefix: "adas_labeling_task1/",
        outputs_s3_prefix: "adas_labeling_task1_output/"
      };
      const result = await createTask(data);
      if (result && typeof result === 'object' && 'id' in result) {
        setResponse(JSON.stringify(result, null, 2));
      } else {
        setError('Unexpected response format');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task');
    }
  };

  const handleListTasksByDataset = async () => {
    try {
      setError('');
      const datasets = await listDatasets();
      
      if (!datasets?.length) {
        throw new Error('Please create a dataset first');
      }

      const result = await listTasksByDataset(datasets[0].id);
      if (Array.isArray(result)) {
        setResponse(JSON.stringify(result, null, 2));
      } else {
        setError('Unexpected response format');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list tasks by dataset');
    }
  };

  const handleFrameExtractionSubmit = async (params: FrameExtractionParams) => {
    try {
      setError('');
      const result = await startFrameExtractionJob(params);
      setResponse(JSON.stringify(result, null, 2));
      setIsFrameExtractionDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start frame extraction job');
    }
  };

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h1"
            description={`Hello, ${user?.name}! You are successfully logged in.`}
          >
            Welcome to Ad Insight Hub
          </Header>
        }
      >
        <Box variant="p">
          This is a simplified version of the application with only essential features.
        </Box>

        <SpaceBetween size="m">
          <ColumnLayout columns={3} variant="text-grid">
            <SpaceBetween size="xs" key="dataset-buttons">
              <Button onClick={handleTestLambda}>
                Test Hello API
              </Button>
              <Button onClick={handleListDatasets}>
                List Datasets
              </Button>
              <Button onClick={handleCreateDataset}>
                Create Dataset
              </Button>
            </SpaceBetween>

            <SpaceBetween size="xs" key="model-buttons">
              <Button onClick={handleListModels}>
                List Models
              </Button>
              <Button onClick={handleCreateModel}>
                Create Model
              </Button>
              <Button onClick={handleTestModelConnection}>
                Test Model Connection
              </Button>
            </SpaceBetween>

            <SpaceBetween size="xs" key="task-buttons">
              <Button onClick={handleListTasks}>
                List Tasks
              </Button>
              <Button onClick={handleCreateTask}>
                Create Task
              </Button>
              <Button onClick={handleListTasksByDataset}>
                List Tasks by Dataset
              </Button>
            </SpaceBetween>
          </ColumnLayout>

          <Button
            variant="primary"
            onClick={() => setIsFrameExtractionDialogOpen(true)}
          >
            Test Frame Extraction
          </Button>

          <FrameExtractionDialog
            open={isFrameExtractionDialogOpen}
            onClose={() => setIsFrameExtractionDialogOpen(false)}
            onSubmit={handleFrameExtractionSubmit}
          />

          {response && (
            <Container>
              <Box variant="pre">
                {response}
              </Box>
            </Container>
          )}

          {error && (
            <Alert type="error">
              {error}
            </Alert>
          )}
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  );
}

export default Home;
