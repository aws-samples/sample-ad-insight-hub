import { useState, useEffect, useCallback } from "react";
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
import Select from "@cloudscape-design/components/select";
import Alert from "@cloudscape-design/components/alert";
import Badge from "@cloudscape-design/components/badge";
import ProgressBar from "@cloudscape-design/components/progress-bar";
import { 
  listTasks, 
  createTask, 
//  getTask, 
  updateTask, 
  deleteTask,
  listDatasets,
  getDataset,
  listModels,
  startFrameExtractionJob
} from "../../api/lambda";

interface Task {
  id: string;
  name: string;
  type: string;
  dataset_id: string;
  frame_width: number;
  frame_interval: number;
  model_id: string;
  task_prompt: string;
  inputs_s3_prefix: string;
  outputs_s3_prefix: string;
  task_status: string;
  created_time: string;
  video_total: number;
  video_succeed: number;
  video_failed: number;
}

interface Dataset {
  id: string;
  name: string;
  s3_prefix?: string;
  description?: string;
}

interface Model {
  id: string;
  name: string;
}

function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingJob, setStartingJob] = useState(false);
  
  // Modal states
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  
  // Form states
  const [name, setName] = useState("");
  const [type, setType] = useState("video-labeling");
  const [datasetId, setDatasetId] = useState("");
  const [frameWidth, setFrameWidth] = useState("640");
  const [frameInterval, setFrameInterval] = useState("2");
  const [modelId, setModelId] = useState("");
  const [taskPrompt, setTaskPrompt] = useState("");
  const [promptTemplate, setPromptTemplate] = useState("");
  const [inputsS3Prefix, setInputsS3Prefix] = useState("");
  const [outputsS3Prefix, setOutputsS3Prefix] = useState("");

  // Load tasks, datasets, and models on component mount
  useEffect(() => {
    fetchTasks();
    fetchDatasets();
    fetchModels();
  }, []);

  const fetchTasks = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await listTasks();
      setTasks(data || []);
    } catch (err) {
      setError("Failed to load tasks. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchDatasets = async () => {
    try {
      const data = await listDatasets();
      setDatasets(data || []);
    } catch (err) {
      console.error("Failed to load datasets:", err);
    }
  };

  const handleDatasetChange = async (datasetId: string) => {
    try {
      setDatasetId(datasetId);
      if (datasetId) {
        // Fetch the dataset details to get the S3 prefix
        const dataset = await getDataset(datasetId);
        if (dataset && dataset.s3_prefix) {
          // Update the inputs S3 prefix with the dataset's S3 prefix
          setInputsS3Prefix(dataset.s3_prefix);
        }
      } else {
        // Clear the inputs S3 prefix if no dataset is selected
        setInputsS3Prefix("");
      }
    } catch (err) {
      console.error("Failed to get dataset details:", err);
      setError("Failed to get dataset details. Please try again.");
    }
  };

  const fetchModels = async () => {
    try {
      const data = await listModels();
      setModels(data || []);
    } catch (err) {
      console.error("Failed to load models:", err);
    }
  };

  const handleCreateTask = async () => {
    try {
      setLoading(true);
      setError(null);
      await createTask({
        name,
        type,
        dataset_id: datasetId,
        frame_width: parseInt(frameWidth),
        frame_interval: parseInt(frameInterval),
        model_id: modelId,
        task_prompt: taskPrompt,
        inputs_s3_prefix: inputsS3Prefix,
        outputs_s3_prefix: outputsS3Prefix
      });
      
      // Reset form and close modal
      resetForm();
      setCreateModalVisible(false);
      
      // Refresh tasks list
      await fetchTasks();
    } catch (err) {
      setError("Failed to create task. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateTask = async () => {
    if (!selectedTask) return;
    
    try {
      setLoading(true);
      setError(null);
      await updateTask(selectedTask.id, {
        name,
        type,
        frame_width: parseInt(frameWidth),
        frame_interval: parseInt(frameInterval),
        model_id: modelId,
        task_prompt: taskPrompt,
        inputs_s3_prefix: inputsS3Prefix,
        outputs_s3_prefix: outputsS3Prefix
      });
      
      // Reset form and close modal
      resetForm();
      setEditModalVisible(false);
      
      // Refresh tasks list
      await fetchTasks();
    } catch (err) {
      setError("Failed to update task. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!selectedTask) return;
    
    try {
      setLoading(true);
      setError(null);
      await deleteTask(selectedTask.id);
      
      // Reset form and close modal
      setSelectedTask(null);
      setDeleteModalVisible(false);
      
      // Refresh tasks list
      await fetchTasks();
    } catch (err) {
      setError("Failed to delete task. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleStartFrameExtraction = async (taskId: string) => {
    try {
      setStartingJob(true);
      setError(null);
      await startFrameExtractionJob({ taskId });
      
      // Refresh tasks list to show updated status
      await fetchTasks();
      
      setError(null); // Clear any previous errors
    } catch (err) {
      setError("Failed to start frame extraction job. Please try again.");
      console.error(err);
    } finally {
      setStartingJob(false);
    }
  };

  const openEditModal = (task: Task) => {
    setSelectedTask(task);
    setName(task.name);
    setType(task.type);
    setDatasetId(task.dataset_id);
    setFrameWidth(task.frame_width.toString());
    setFrameInterval(task.frame_interval.toString());
    setModelId(task.model_id);
    setTaskPrompt(task.task_prompt);
    setInputsS3Prefix(task.inputs_s3_prefix);
    setOutputsS3Prefix(task.outputs_s3_prefix);
    setEditModalVisible(true);
  };

  const openDeleteModal = (task: Task) => {
    setSelectedTask(task);
    setDeleteModalVisible(true);
  };

  // Import prompt templates
  const promptTemplates = {
    claude: `{
  "anthropic_version": "bedrock-2023-05-31",
  "max_tokens": 1500,
  "system": "你是一位经验丰富的自动驾驶数据标注专家，你应当：\\n- 优先关注道路及其周边区域与标注要求相符合的特征\\n- 将连续画面视为完整视频，注意场景的连续性和变化，并跟踪车辆行人的运动轨迹\\n- 一步一步来，认真思考每一帧画面是否体现了与标注要求相符合的证据\\n- 保持开放而谨慎的判断态度，既不遗漏符合特征的真实场景，也不过度推测\\n\\n你应当避免：\\n- 过度严格的判断标准导致遗漏与标注要求相关的场景\\n- 在没有实际证据情况下联想、猜测相关场景的存在\\n- 对模糊不清的场景做出武断判断\\n- 忽视视频帧之间的时序关联性\\n\\n",
  "messages": [
    {
      "role": "user",
      "content": [
        {
          "type": "text",
          "text": "你要完成的标注任务为：\\n    分析接下来展示的连续视频帧内容（该视频由车辆前置摄像头拍摄，车辆自身在向前行驶），请判断以下问题并输出结论：\\n    1. **是否存在道路施工场景。**，对应标注字段为 is_road_construction 及 reason_road_construction\\n    2. **是否存在经过桥墩。**，对应标注字段为 is_flyover_pier 及 reason_flyover_pier\\n    3. **是否存在自车右转。**，对应标注字段为 is_turn_right 及 reason_turn_right\\n\\n    判断依据和输出格式要求如下：\\n\\n    <judgment_criteria>\\n    判断依据\\n\\n    是否存在道路施工场景（road_construction）：\\n    - 存在以下情况时判定为true，否则为false：\\n        - 道路上或道路旁有施工警示标志或施工车辆\\n        - 路面或路面周围存在明显的施工痕迹或改造迹象\\n        - 有施工设备、施工人员出现\\n        - 有迹象显示路锥、路桩、警戒线等警示设施构成隔离区域\\n    - 以下情况不足以判定为true：\\n        - 普通车辆（除一般小型车辆外，也包括大客车、公交车、卡车、物流货运车辆）的正常通行\\n        - 远离道路有在建的建筑物\\n        - 有穿反光衣的行人但没有其他施工设施和标志\\n        - 城市道路有隔离逆向车道的栅栏、路墩、桥墩，但没有其他施工特征或警示设施\\n        - 道路岔口、人行道或道路两侧行人出入口有少量的固定路桩或防撞路墩（颜色一般为红白相间或黑黄相间），但没有其他迹象显示这里属于施工现场\\n        - 远离道路的位置有施工车辆静止停放，但没有其他有施工警示标志显示附近是施工现场\\n        - 道路两侧有禁止停车、限速等普通交通标志牌且没有其他迹象显示附近有施工现场\\n        - 有在路上行驶的道路养护车辆、救援车辆，且没有其他迹象显示其正在进行施工作业\\n        - 有在路上行驶的施工车辆，但没有其他迹象显示其正在进行施工作业\\n        - 画面模糊导致无法确认\\n    - 请注意区分：\\n        - 道路中央分离对向车道的隔离带、隔离护栏、栅栏等不属于施工围挡或施工特征\\n        - 道路两侧的普通路墩、路桩、路桥墩等警示设施一般不属于施工隔离设施，如果没有其他施工特征，则不应视为施工区域；施工区域的警示设施一般有明显的警示特征，如条纹、鲜艳的色彩等\\n        - 道路路口或隔离带前方的防撞路墩是正常的交通设施，不属于施工警示设施\\n        - 施工人员一般戴安全帽、穿反光服，环卫工人虽然也穿反光服但一般不戴安全帽，有环卫工人不算施工特征\\n\\n    是否存在经过桥墩（flyover_pier）：\\n    - 存在以下情况时判定为true，否则为false：\\n        - 自车穿过桥墩支撑的立交桥、公路桥、高架桥等交通设施下方\\n    - 以下情况不足以判定为true：\\n        - 只是画面一侧经过桥墩，自车并未从立交桥、公路桥、高架桥等交通设施下方穿过\\n        - 视频中没有明确特征证明有桥墩\\n\\n    是否存在自车右转（turn_right）：\\n    - 存在以下情况时判定为true，否则为false：\\n        - 自车在任何情况下发生向右转向，注意视频要体现自车经历一个转向过程\\n        - 遇到岔路口，自车驶向右侧路口\\n    - 以下情况不足以判定为true：\\n        - 自车行驶过程中向右变道而不是右转\\n    </judgment_criteria>\\n\\n    <output_format>\\n    输出格式\\n\\n    请基于标注任务要求为JSON字段赋值，并严格按照以下JSON格式返回分析结果：\\n    {\\n        \\"reason_road_construction\\": \\"用不超过100个中文字符总结你的判定逻辑并指出影响你决策的关键帧是哪几帧(必须用中文描述,不使用双引号,需转义特殊字符)\\",\\n        \\"is_road_construction\\": true或false\\n        \\"reason_flyover_pier\\": \\"用不超过100个中文字符总结你的判定逻辑并指出影响你决策的关键帧是哪几帧(必须用中文描述,不使用双引号,需转义特殊字符)\\",\\n        \\"is_flyover_pier\\": true或false\\n        \\"reason_turn_right\\": \\"用不超过100个中文字符总结你的判定逻辑并指出影响你决策的关键帧是哪几帧(必须用中文描述,不使用双引号,需转义特殊字符)\\",\\n        \\"is_turn_right\\": true或false\\n    }\\n    注意：返回的JSON必须可直接解析，不要包含任何额外输出。\\n    </output_format>\\n\\n连续视频帧内容如下：\\n\\n"
        },
        *[{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": frame}} for frame in frames]
      ]
    }
  ],
  "temperature": 0.2
}`,
    nova: `{
  "system": [
    {
      "text": "你是一个专门分析交通和城市场景的AI助手，能够通过观察连续图像判断是否存在施工现场和交通堵塞情况。"
    }
  ],
  "messages": [
    {
      "role": "user",
      "content": [
        {
          "text": "分析这些连续的图像帧，它们代表一段视频的内容。请判断这些图像中是否存在以下两种情况:\\n\\n1. 施工现场 (Construction Site)\\n2. 交通堵塞 (Traffic Jam)\\n\\n对于每一种情况，请提供判断结果(true/false)以及简短的判断依据(30个字以内)。\\n\\n请按照以下JSON格式输出结果:\\n{\\n  \\"is_construction\\": true/false,\\n  \\"reason_construction\\": \\"这里是判断施工现场存在与否的依据(30字以内)\\",\\n  \\"is_traffic_jam\\": true/false,\\n  \\"reason_traffic_jam\\": \\"这里是判断交通堵塞存在与否的依据(30字以内)\\"\\n}"
        },
        *[{"image": {"format": "jpeg", "source": {"bytes": frame}}} for frame in frames]
      ]
    }
  ],
  "inferenceConfig": {
    "maxTokens": 1024,
    "temperature": 0.2,
    "topP": 0.9
  }
}`,
    openai: `{
  "model": "mistralai/Pixtral-12B-2409",
  "messages": [
    {
      "role": "user",
      "content": [
        {
          "type": "text",
          "text": "你是一个汽车自动驾驶数据标注员，将按要求完成下文描述的视频标注任务：\\n    请分析前面的系列图片，这些图片是从一个视频中每隔 1.58 秒顺序提取的。\\n    请考虑时间顺序和时间间隔，尽可能详细地分析这些图片代表的视频内容，并判断视频中是否存在道路施工场景。\\n\\n    请严格按照以下 JSON 结构返回分析结果：\\n    {\\n        \\"video_content\\": \\"用不超过50个中文字符总结视频符合道路施工场景的特征(必须用中文描述, 内容中不要出现双引号, 必要时用单引号代替, 并严格按照JSON字符串规则使用反斜杠对特殊字符进行转义, 如果没做转义我就开除你。)\\",\\n        \\"is_road_construction\\": true 或 false  // true 表示存在道路施工场景, false 表示不存在\\n    }\\n\\n    请确保您的回答是有效的 JSON 格式（不在 JSON 前后增加任何字符），可以直接被解析。"
        },
        *[{"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{frame}"}} for frame in frames]
      ]
    }
  ],
  "max_tokens": 1500,
  "temperature": 0.2
}`
  };

  // Load prompt template content
  const loadPromptTemplate = useCallback((templateName: string) => {
    try {
      setPromptTemplate(templateName);
      
      if (templateName === "claude") {
        setTaskPrompt(promptTemplates.claude);
      } else if (templateName === "nova") {
        setTaskPrompt(promptTemplates.nova);
      } else if (templateName === "openai") {
        setTaskPrompt(promptTemplates.openai);
      }
    } catch (err) {
      console.error("Failed to load prompt template:", err);
      setError("Failed to load prompt template. Please try again.");
    }
  }, []);

  const resetForm = () => {
    setName("");
    setType("video-labeling");
    setDatasetId("");
    setFrameWidth("640");
    setFrameInterval("2");
    setModelId("");
    setTaskPrompt("");
    setPromptTemplate("");
    setInputsS3Prefix("");
    setOutputsS3Prefix("");
    setSelectedTask(null);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'CREATED':
        return <Badge color="blue">Created</Badge>;
      case 'RUNNING':
        return <Badge color="green">Running</Badge>;
      case 'JOB_DONE':
        return <Badge color="grey">Completed</Badge>;
      case 'FAILED':
        return <Badge color="red">Failed</Badge>;
      default:
        return <Badge color="grey">{status}</Badge>;
    }
  };

  const getProgressPercentage = (task: Task) => {
    if (task.video_total === 0) return 0;
    return Math.round(((task.video_succeed + task.video_failed) / task.video_total) * 100);
  };

  const getDatasetName = (datasetId: string) => {
    const dataset = datasets.find(d => d.id === datasetId);
    return dataset ? dataset.name : datasetId;
  };

  const getModelName = (modelId: string) => {
    const model = models.find(m => m.id === modelId);
    return model ? model.name : modelId;
  };

  return (
    <SpaceBetween size="l">
      {error && <Alert type="error">{error}</Alert>}
      
      <Container
        header={
          <Header
            variant="h2"
            description="Manage your VLM labeling tasks"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={fetchTasks} iconName="refresh">
                  Refresh
                </Button>
                <Button variant="primary" onClick={() => {
                  resetForm();
                  setCreateModalVisible(true);
                }}>
                  Create task
                </Button>
              </SpaceBetween>
            }
          >
            Labeling Tasks
          </Header>
        }
      >
        <Table
          items={tasks}
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              cell: item => item.name,
              sortingField: "name"
            },
            {
              id: "dataset",
              header: "Dataset",
              cell: item => (
                <div style={{ 
                  wordBreak: "break-all", 
                  whiteSpace: "normal", 
                  maxWidth: "200px",
                  overflowWrap: "break-word"
                }}>
                  {getDatasetName(item.dataset_id)}
                </div>
              )
            },
            {
              id: "model",
              header: "Model",
              cell: item => (
                <div style={{ 
                  wordBreak: "break-all", 
                  whiteSpace: "normal", 
                  maxWidth: "200px",
                  overflowWrap: "break-word"
                }}>
                  {getModelName(item.model_id)}
                </div>
              )
            },
            {
              id: "status",
              header: "Status",
              cell: item => getStatusBadge(item.task_status)
            },
            {
              id: "progress",
              header: "Progress",
              cell: item => (
                <div style={{ width: "150px" }}>
                  <ProgressBar 
                    value={getProgressPercentage(item)} 
                    label={`${item.video_succeed + item.video_failed}/${item.video_total}`}
                    description={`Success: ${item.video_succeed}, Failed: ${item.video_failed}`}
                  />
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
              width: 350,
              cell: item => (
                <SpaceBetween direction="horizontal" size="xs">
                  {item.task_status === 'CREATED' && (
                    <Button 
                      onClick={() => handleStartFrameExtraction(item.id)}
                      loading={startingJob}
                      disabled={startingJob}
                    >
                      Start Job
                    </Button>
                  )}
                  <Button onClick={() => openEditModal(item)}>Edit</Button>
                  <Button variant="link" onClick={() => openDeleteModal(item)}>Delete</Button>
                </SpaceBetween>
              )
            }
          ]}
          loading={loading}
          loadingText="Loading tasks"
          empty={
            <Box textAlign="center" color="inherit">
              <b>No tasks</b>
              <Box padding={{ bottom: "s" }} variant="p" color="inherit">
                No labeling tasks to display.
              </Box>
              <Button onClick={() => {
                resetForm();
                setCreateModalVisible(true);
              }}>Create task</Button>
            </Box>
          }
          header={
            <Header counter={`(${tasks.length})`}>Labeling Tasks</Header>
          }
        />
      </Container>

      {/* Create Task Modal */}
      <Modal
        visible={createModalVisible}
        onDismiss={() => setCreateModalVisible(false)}
        header="Create Labeling Task"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setCreateModalVisible(false)}>Cancel</Button>
            <Button 
              variant="primary" 
              onClick={handleCreateTask} 
              disabled={!name || !datasetId || !modelId || !inputsS3Prefix || !outputsS3Prefix}
            >
              Create
            </Button>
          </SpaceBetween>
        }
        size="large"
      >
        <SpaceBetween size="l">
          <FormField label="Name" description="Task name (cannot be modified)">
            <Input
              value={name}
              onChange={event => setName(event.detail.value)}
              placeholder="My Labeling Task"
              disabled={false}
            />
          </FormField>
          
          <FormField label="Type" description="Task type (cannot be modified)">
            <Select
              selectedOption={{ label: "Video Labeling", value: "video-labeling" }}
              onChange={event => setType(event.detail.selectedOption.value || "video-labeling")}
              options={[
                { label: "Video Labeling", value: "video-labeling" }
              ]}
              disabled={false}
            />
          </FormField>
          
          <FormField label="Dataset" description="Select the dataset for this task">
            <Select
              selectedOption={
                datasetId ? 
                { 
                  label: getDatasetName(datasetId), 
                  value: datasetId 
                } : null
              }
              onChange={event => handleDatasetChange(event.detail.selectedOption.value || "")}
              options={datasets.map(dataset => ({
                label: dataset.name,
                value: dataset.id
              }))}
              placeholder="Select a dataset"
            />
          </FormField>
          
          <FormField label="Frame Width" description="Enter the width of extracted frames in pixels">
            <Input
              value={frameWidth}
              onChange={event => setFrameWidth(event.detail.value)}
              type="number"
            />
          </FormField>
          
          <FormField label="Frame Interval" description="Enter the interval between frames in seconds">
            <Input
              value={frameInterval}
              onChange={event => setFrameInterval(event.detail.value)}
              type="number"
            />
          </FormField>
          
          <FormField label="Model" description="Model (cannot be modified)">
            <Select
              selectedOption={
                modelId ? 
                { 
                  label: getModelName(modelId), 
                  value: modelId 
                } : null
              }
              onChange={event => setModelId(event.detail.selectedOption.value || "")}
              options={models.map(model => ({
                label: model.name,
                value: model.id
              }))}
              placeholder="Select a model"
              disabled={false}
            />
          </FormField>
          
          <FormField label="Task Prompt" description="Enter the prompt for the model">
            <SpaceBetween size="s">
              <Select
                selectedOption={
                  promptTemplate ? 
                  { 
                    label: promptTemplate === "claude" ? "Claude Prompt" : 
                           promptTemplate === "nova" ? "Nova Prompt" : 
                           promptTemplate === "openai" ? "OpenAI Prompt" : "",
                    value: promptTemplate 
                  } : null
                }
                onChange={event => loadPromptTemplate(event.detail.selectedOption.value || "")}
                options={[
                  { label: "Claude Prompt", value: "claude" },
                  { label: "Nova Prompt", value: "nova" },
                  { label: "OpenAI Prompt", value: "openai" }
                ]}
                placeholder="Select a prompt template"
              />
              <Textarea
                value={taskPrompt}
                onChange={event => setTaskPrompt(event.detail.value)}
                placeholder="Enter your task prompt here"
                rows={5}
              />
            </SpaceBetween>
          </FormField>
          
          <FormField label="Inputs S3 Prefix" description="Automatically set based on selected dataset">
            <Input
              value={inputsS3Prefix}
              onChange={event => setInputsS3Prefix(event.detail.value)}
              placeholder="adas_labeling_task1/"
              disabled={true}
            />
          </FormField>
          
          <FormField label="Outputs S3 Prefix" description="Enter the S3 prefix for output files">
            <Input
              value={outputsS3Prefix}
              onChange={event => setOutputsS3Prefix(event.detail.value)}
              placeholder="adas_labeling_task1_output1/"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      {/* Edit Task Modal */}
      <Modal
        visible={editModalVisible}
        onDismiss={() => setEditModalVisible(false)}
        header="Edit Labeling Task"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setEditModalVisible(false)}>Cancel</Button>
            <Button 
              variant="primary" 
              onClick={handleUpdateTask} 
              disabled={!name || !datasetId || !modelId || !inputsS3Prefix || !outputsS3Prefix}
            >
              Save
            </Button>
          </SpaceBetween>
        }
        size="large"
      >
        <SpaceBetween size="l">
          <FormField label="Name" description="Task name (cannot be modified)">
            <Input
              value={name}
              onChange={event => setName(event.detail.value)}
              placeholder="My Labeling Task"
              disabled={true}
            />
          </FormField>
          
          <FormField label="Type" description="Task type (cannot be modified)">
            <Select
              selectedOption={{ label: "Video Labeling", value: "video-labeling" }}
              onChange={event => setType(event.detail.selectedOption.value || "video-labeling")}
              options={[
                { label: "Video Labeling", value: "video-labeling" }
              ]}
              disabled={true}
            />
          </FormField>
          
          <FormField label="Dataset" description="Select the dataset for this task">
            <Select
              selectedOption={
                datasetId ? 
                { 
                  label: getDatasetName(datasetId), 
                  value: datasetId 
                } : null
              }
              onChange={event => setDatasetId(event.detail.selectedOption.value || "")}
              options={datasets.map(dataset => ({
                label: dataset.name,
                value: dataset.id
              }))}
              placeholder="Select a dataset"
              disabled={true} // Cannot change dataset after creation
            />
          </FormField>
          
          <FormField label="Frame Width" description="Enter the width of extracted frames in pixels">
            <Input
              value={frameWidth}
              onChange={event => setFrameWidth(event.detail.value)}
              type="number"
            />
          </FormField>
          
          <FormField label="Frame Interval" description="Enter the interval between frames in seconds">
            <Input
              value={frameInterval}
              onChange={event => setFrameInterval(event.detail.value)}
              type="number"
            />
          </FormField>
          
          <FormField label="Model" description="Model (cannot be modified)">
            <Select
              selectedOption={
                modelId ? 
                { 
                  label: getModelName(modelId), 
                  value: modelId 
                } : null
              }
              onChange={event => setModelId(event.detail.selectedOption.value || "")}
              options={models.map(model => ({
                label: model.name,
                value: model.id
              }))}
              placeholder="Select a model"
              disabled={true}
            />
          </FormField>
          
          <FormField label="Task Prompt" description="Enter the prompt for the model">
            <SpaceBetween size="s">
              <Select
                selectedOption={
                  promptTemplate ? 
                  { 
                    label: promptTemplate === "claude" ? "Claude Prompt" : 
                           promptTemplate === "nova" ? "Nova Prompt" : 
                           promptTemplate === "openai" ? "OpenAI Prompt" : "",
                    value: promptTemplate 
                  } : null
                }
                onChange={event => loadPromptTemplate(event.detail.selectedOption.value || "")}
                options={[
                  { label: "Claude Prompt", value: "claude" },
                  { label: "Nova Prompt", value: "nova" },
                  { label: "OpenAI Prompt", value: "openai" }
                ]}
                placeholder="Select a prompt template"
              />
              <Textarea
                value={taskPrompt}
                onChange={event => setTaskPrompt(event.detail.value)}
                placeholder="Enter your task prompt here"
                rows={5}
              />
            </SpaceBetween>
          </FormField>
          
          <FormField label="Inputs S3 Prefix" description="S3 prefix for input files (cannot be modified)">
            <Input
              value={inputsS3Prefix}
              onChange={event => setInputsS3Prefix(event.detail.value)}
              placeholder="adas_labeling_task1/"
              disabled={true}
            />
          </FormField>
          
          <FormField label="Outputs S3 Prefix" description="Enter the S3 prefix for output files">
            <Input
              value={outputsS3Prefix}
              onChange={event => setOutputsS3Prefix(event.detail.value)}
              placeholder="adas_labeling_task1_output/"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      {/* Delete Task Modal */}
      <Modal
        visible={deleteModalVisible}
        onDismiss={() => setDeleteModalVisible(false)}
        header="Delete Labeling Task"
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={() => setDeleteModalVisible(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleDeleteTask}>
              Delete
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <Box variant="p">
            Are you sure you want to delete the labeling task "{selectedTask?.name}"? This action cannot be undone.
          </Box>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  );
}

export default Tasks;
