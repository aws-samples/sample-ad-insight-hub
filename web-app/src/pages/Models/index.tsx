import { useState, useEffect } from "react";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Button from "@cloudscape-design/components/button";
import Box from "@cloudscape-design/components/box";
import Modal from "@cloudscape-design/components/modal";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Textarea from "@cloudscape-design/components/textarea";
import Alert from "@cloudscape-design/components/alert";
import { 
  listModels, 
  createModel, 
  updateModel, 
  deleteModel, 
  testModelConnection 
} from "../../api/lambda";

interface Model {
  id: string;
  name: string;
  model_endpoint: string;
  model_request_headers: string;
  default_prompt: string;
  created_time: string;
}

function Models() {
  const [models, setModels] = useState<Model[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  
  // Modal states
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [testModalVisible, setTestModalVisible] = useState(false);
  const [selectedModel, setSelectedModel] = useState<Model | null>(null);
  
  // Form states
  const [name, setName] = useState("");
  const [modelEndpoint, setModelEndpoint] = useState("");
  const [modelRequestHeaders, setModelRequestHeaders] = useState("{}");
  const [defaultPrompt, setDefaultPrompt] = useState("");

  // Load models on component mount
  useEffect(() => {
    fetchModels();
  }, []);

  const fetchModels = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await listModels();
      setModels(data || []);
    } catch (err) {
      setError("Failed to load models. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateModel = async () => {
    try {
      setLoading(true);
      setError(null);
      await createModel({
        name,
        model_endpoint: modelEndpoint,
        model_request_headers: modelRequestHeaders,
        default_prompt: defaultPrompt
      });
      
      // Reset form and close modal
      resetForm();
      setCreateModalVisible(false);
      
      // Refresh models list
      await fetchModels();
    } catch (err) {
      setError("Failed to create model. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateModel = async () => {
    if (!selectedModel) return;
    
    try {
      setLoading(true);
      setError(null);
      await updateModel(selectedModel.id, {
        name,
        model_endpoint: modelEndpoint,
        model_request_headers: modelRequestHeaders,
        default_prompt: defaultPrompt
      });
      
      // Reset form and close modal
      resetForm();
      setEditModalVisible(false);
      
      // Refresh models list
      await fetchModels();
    } catch (err) {
      setError("Failed to update model. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteModel = async () => {
    if (!selectedModel) return;
    
    try {
      setLoading(true);
      setError(null);
      await deleteModel(selectedModel.id);
      
      // Reset form and close modal
      setSelectedModel(null);
      setDeleteModalVisible(false);
      
      // Refresh models list
      await fetchModels();
    } catch (err) {
      setError("Failed to delete model. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleTestConnection = async () => {
    if (!selectedModel) return;
    
    try {
      setTestingConnection(true);
      setError(null);
      const result = await testModelConnection(selectedModel.id);
      setTestResult(result);
    } catch (err) {
      setError("Failed to test model connection. Please try again.");
      console.error(err);
    } finally {
      setTestingConnection(false);
    }
  };

  const openEditModal = (model: Model) => {
    setSelectedModel(model);
    setName(model.name);
    setModelEndpoint(model.model_endpoint);
    setModelRequestHeaders(model.model_request_headers);
    setDefaultPrompt(model.default_prompt);
    setEditModalVisible(true);
  };

  const openDeleteModal = (model: Model) => {
    setSelectedModel(model);
    setDeleteModalVisible(true);
  };

  const openTestModal = (model: Model) => {
    setSelectedModel(model);
    setTestResult(null);
    setTestModalVisible(true);
  };

  const resetForm = () => {
    setName("");
    setModelEndpoint("");
    setModelRequestHeaders("{}");
    setDefaultPrompt("");
    setSelectedModel(null);
  };

  return (
    <SpaceBetween size="l">
      {error && <Alert type="error">{error}</Alert>}
      
      <Container
        header={
          <Header
            variant="h2"
            description="Manage your VLM models"
            actions={
              <Button variant="primary" onClick={() => {
                resetForm();
                setCreateModalVisible(true);
              }}>
                Create model
              </Button>
            }
          >
            Models
          </Header>
        }
      >
        <Table
          items={models}
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              cell: item => item.name,
              sortingField: "name"
            },
            {
              id: "model_endpoint",
              header: "Endpoint",
              cell: item => (
                <div style={{ 
                  wordBreak: "break-all", 
                  whiteSpace: "normal", 
                  maxWidth: "400px",
                  overflowWrap: "break-word"
                }}>
                  {item.model_endpoint}
                </div>
              )
            },
            {
              id: "created_time",
              header: "Created",
              cell: item => new Date(item.created_time).toLocaleString()
            },
            {
              id: "actions",
              header: "Actions",
              width: 300,
              cell: item => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button onClick={() => openTestModal(item)}>Test Connection</Button>
                  <Button onClick={() => openEditModal(item)}>Edit</Button>
                  <Button variant="link" onClick={() => openDeleteModal(item)}>Delete</Button>
                </SpaceBetween>
              )
            }
          ]}
          loading={loading}
          loadingText="Loading models"
          empty={
            <Box textAlign="center" color="inherit">
              <b>No models</b>
              <Box padding={{ bottom: "s" }} variant="p" color="inherit">
                No models to display.
              </Box>
              <Button onClick={() => {
                resetForm();
                setCreateModalVisible(true)
              }}>Create model</Button>
            </Box>
          }
          header={
            <Header counter={`(${models.length})`}>Models</Header>
          }
        />
      </Container>

      {/* Create Model Modal */}
      <Modal
        visible={createModalVisible}
        onDismiss={() => setCreateModalVisible(false)}
        header="Create Model"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setCreateModalVisible(false)}>Cancel</Button>
            <Button 
              variant="primary" 
              onClick={handleCreateModel} 
              disabled={!name || !modelEndpoint || !defaultPrompt}
            >
              Create
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <FormField label="Name" description="Enter a name for your model">
            <Input
              value={name}
              onChange={event => setName(event.detail.value)}
              placeholder="My Model"
            />
          </FormField>
          
          <FormField label="Model Endpoint" description="Enter the endpoint URL for your model">
            <Input
              value={modelEndpoint}
              onChange={event => setModelEndpoint(event.detail.value)}
              placeholder="https://bedrock-runtime.us-west-2.amazonaws.com/model/us.anthropic.claude-3-5-sonnet-20241022-v2%3A0/invoke"
            />
          </FormField>
          
          <FormField label="Request Headers" description="Enter the request headers as JSON">
            <Textarea
              value={modelRequestHeaders}
              onChange={event => setModelRequestHeaders(event.detail.value)}
              placeholder='{"Authorization": "Bearer YOUR_API_KEY"}'
            />
          </FormField>
          
          <FormField label="Default Prompt" description="Enter the default prompt for your model">
            <Textarea
              value={defaultPrompt}
              onChange={event => setDefaultPrompt(event.detail.value)}
              placeholder="Enter your default prompt here"
              rows={5}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      {/* Edit Model Modal */}
      <Modal
        visible={editModalVisible}
        onDismiss={() => setEditModalVisible(false)}
        header="Edit Model"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setEditModalVisible(false)}>Cancel</Button>
            <Button 
              variant="primary" 
              onClick={handleUpdateModel} 
              disabled={!name || !modelEndpoint || !defaultPrompt}
            >
              Save
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <FormField label="Name" description="Enter a name for your model">
            <Input
              value={name}
              onChange={event => setName(event.detail.value)}
              placeholder="My Model"
            />
          </FormField>
          
          <FormField label="Model Endpoint" description="Enter the endpoint URL for your model">
            <Input
              value={modelEndpoint}
              onChange={event => setModelEndpoint(event.detail.value)}
              placeholder="https://api.example.com/v1/chat/completions"
            />
          </FormField>
          
          <FormField label="Request Headers" description="Enter the request headers as JSON">
            <Textarea
              value={modelRequestHeaders}
              onChange={event => setModelRequestHeaders(event.detail.value)}
              placeholder='{"Authorization": "Bearer YOUR_API_KEY"}'
            />
          </FormField>
          
          <FormField label="Default Prompt" description="Enter the default prompt for your model">
            <Textarea
              value={defaultPrompt}
              onChange={event => setDefaultPrompt(event.detail.value)}
              placeholder="Enter your default prompt here"
              rows={5}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      {/* Delete Model Modal */}
      <Modal
        visible={deleteModalVisible}
        onDismiss={() => setDeleteModalVisible(false)}
        header="Delete Model"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setDeleteModalVisible(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleDeleteModel}>
              Delete
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <Box variant="p">
            Are you sure you want to delete the model "{selectedModel?.name}"? This action cannot be undone.
          </Box>
        </SpaceBetween>
      </Modal>

      {/* Test Connection Modal */}
      <Modal
        visible={testModalVisible}
        onDismiss={() => setTestModalVisible(false)}
        header="Test Model Connection"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setTestModalVisible(false)}>Close</Button>
            <Button 
              variant="primary" 
              onClick={handleTestConnection} 
              loading={testingConnection}
              disabled={testingConnection}
            >
              Test Connection
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <Box variant="p">
            Testing connection for model "{selectedModel?.name}".
          </Box>
          
          {testResult && (
            <Box>
              <h4>Test Result:</h4>
              <pre style={{ 
                backgroundColor: "#f5f5f5", 
                padding: "10px", 
                borderRadius: "4px",
                maxHeight: "300px",
                overflow: "auto"
              }}>
                {JSON.stringify(testResult, null, 2)}
              </pre>
            </Box>
          )}
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  );
}

export default Models;
