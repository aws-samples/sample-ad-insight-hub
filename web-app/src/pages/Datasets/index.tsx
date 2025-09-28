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
import { listDatasets, createDataset, updateDataset, deleteDataset } from "../../api/lambda";

interface Dataset {
  id: string;
  name: string;
  description: string;
  s3_prefix: string;
  created_time: string;
}

function Datasets() {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Modal states
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [selectedDataset, setSelectedDataset] = useState<Dataset | null>(null);
  
  // Form states
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [s3Prefix, setS3Prefix] = useState("");

  // Load datasets on component mount
  useEffect(() => {
    fetchDatasets();
  }, []);

  const fetchDatasets = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await listDatasets();
      setDatasets(data || []);
    } catch (err) {
      setError("Failed to load datasets. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDataset = async () => {
    try {
      setLoading(true);
      setError(null);
      await createDataset({
        name,
        description,
        s3_prefix: s3Prefix
      });
      
      // Reset form and close modal
      resetForm();
      setCreateModalVisible(false);
      
      // Refresh datasets list
      await fetchDatasets();
    } catch (err) {
      setError("Failed to create dataset. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateDataset = async () => {
    if (!selectedDataset) return;
    
    try {
      setLoading(true);
      setError(null);
      await updateDataset(selectedDataset.id, {
        name,
        description,
        s3_prefix: s3Prefix
      });
      
      // Reset form and close modal
      resetForm();
      setEditModalVisible(false);
      
      // Refresh datasets list
      await fetchDatasets();
    } catch (err) {
      setError("Failed to update dataset. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteDataset = async () => {
    if (!selectedDataset) return;
    
    try {
      setLoading(true);
      setError(null);
      await deleteDataset(selectedDataset.id);
      
      // Reset form and close modal
      setSelectedDataset(null);
      setDeleteModalVisible(false);
      
      // Refresh datasets list
      await fetchDatasets();
    } catch (err) {
      setError("Failed to delete dataset. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const openEditModal = (dataset: Dataset) => {
    setSelectedDataset(dataset);
    setName(dataset.name);
    setDescription(dataset.description);
    setS3Prefix(dataset.s3_prefix);
    setEditModalVisible(true);
  };

  const openDeleteModal = (dataset: Dataset) => {
    setSelectedDataset(dataset);
    setDeleteModalVisible(true);
  };

  const resetForm = () => {
    setName("");
    setDescription("");
    setS3Prefix("");
    setSelectedDataset(null);
  };

  return (
    <SpaceBetween size="l">
      {error && <Alert type="error">{error}</Alert>}
      
      <Container
        header={
          <Header
            variant="h2"
            description="Manage your datasets for VLM labeling"
            actions={
              <Button variant="primary" onClick={() => {
                resetForm();
                setCreateModalVisible(true);
              }}>
                Create dataset
              </Button>
            }
          >
            Datasets
          </Header>
        }
      >
        <Table
          items={datasets}
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              cell: item => item.name,
              sortingField: "name"
            },
            {
              id: "description",
              header: "Description",
              cell: item => (
                <div style={{ 
                  wordBreak: "break-all", 
                  whiteSpace: "normal", 
                  maxWidth: "300px",
                  overflowWrap: "break-word"
                }}>
                  {item.description}
                </div>
              )
            },
            {
              id: "s3_prefix",
              header: "S3 Prefix",
              cell: item => (
                <div style={{ 
                  wordBreak: "break-all", 
                  whiteSpace: "normal", 
                  maxWidth: "300px",
                  overflowWrap: "break-word"
                }}>
                  {item.s3_prefix}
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
                  <Button onClick={() => openEditModal(item)}>Edit</Button>
                  <Button variant="link" onClick={() => openDeleteModal(item)}>Delete</Button>
                </SpaceBetween>
              )
            }
          ]}
          loading={loading}
          loadingText="Loading datasets"
          empty={
            <Box textAlign="center" color="inherit">
              <b>No datasets</b>
              <Box padding={{ bottom: "s" }} variant="p" color="inherit">
                No datasets to display.
              </Box>
              <Button onClick={() => {
                resetForm();
                setCreateModalVisible(true);
              }}>Create dataset</Button>
            </Box>
          }
          header={
            <Header counter={`(${datasets.length})`}>Datasets</Header>
          }
        />
      </Container>

      {/* Create Dataset Modal */}
      <Modal
        visible={createModalVisible}
        onDismiss={() => setCreateModalVisible(false)}
        header="Create Dataset"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setCreateModalVisible(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleCreateDataset} disabled={!name || !s3Prefix}>
              Create
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <FormField label="Name" description="Enter a name for your dataset">
            <Input
              value={name}
              onChange={event => setName(event.detail.value)}
              placeholder="My Dataset"
            />
          </FormField>
          
          <FormField label="Description" description="Enter a description for your dataset">
            <Textarea
              value={description}
              onChange={event => setDescription(event.detail.value)}
              placeholder="Dataset description"
            />
          </FormField>
          
          <FormField label="S3 Prefix" description="Enter the S3 prefix for your dataset">
            <Input
              value={s3Prefix}
              onChange={event => setS3Prefix(event.detail.value)}
              placeholder="s3://bucket-name/prefix/"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      {/* Edit Dataset Modal */}
      <Modal
        visible={editModalVisible}
        onDismiss={() => setEditModalVisible(false)}
        header="Edit Dataset"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setEditModalVisible(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleUpdateDataset} disabled={!name || !s3Prefix}>
              Save
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <FormField label="Name" description="Enter a name for your dataset">
            <Input
              value={name}
              onChange={event => setName(event.detail.value)}
              placeholder="My Dataset"
            />
          </FormField>
          
          <FormField label="Description" description="Enter a description for your dataset">
            <Textarea
              value={description}
              onChange={event => setDescription(event.detail.value)}
              placeholder="Dataset description"
            />
          </FormField>
          
          <FormField label="S3 Prefix" description="Enter the S3 prefix for your dataset">
            <Input
              value={s3Prefix}
              onChange={event => setS3Prefix(event.detail.value)}
              placeholder="s3://bucket-name/prefix/"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      {/* Delete Dataset Modal */}
      <Modal
        visible={deleteModalVisible}
        onDismiss={() => setDeleteModalVisible(false)}
        header="Delete Dataset"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setDeleteModalVisible(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleDeleteDataset}>
              Delete
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <Box variant="p">
            Are you sure you want to delete the dataset "{selectedDataset?.name}"? This action cannot be undone.
          </Box>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  );
}

export default Datasets;
