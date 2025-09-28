import { useState } from 'react';
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Button from "@cloudscape-design/components/button";

interface FrameExtractionDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (params: FrameExtractionParams) => void;
}

export interface FrameExtractionParams {
  taskId: string;
}

export default function FrameExtractionDialog({
  open,
  onClose,
  onSubmit
}: FrameExtractionDialogProps) {
  const [taskId, setTaskId] = useState('');

  const handleSubmit = () => {
    onSubmit({ taskId });
  };

  return (
    <Modal
      visible={open}
      onDismiss={onClose}
      header="Frame Extraction Parameters"
      footer={
        <SpaceBetween direction="horizontal" size="xs">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={handleSubmit}>Submit</Button>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <FormField
          label="LabelingTask taskId"
          description="Enter the task ID for frame extraction"
        >
          <Input
            value={taskId}
            onChange={event => setTaskId(event.detail.value)}
            placeholder="64a4df81-d741-4a72-8b48-e19c23afd206"
          />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}
