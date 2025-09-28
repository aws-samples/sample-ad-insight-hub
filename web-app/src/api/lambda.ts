import { getCurrentSession } from '../config/auth';

async function callApi(endpoint: string, method: string = 'GET', body?: any) {
  const token = await getCurrentSession();
  if (!token) {
    throw new Error('No authentication token found');
  }

  const options: RequestInit = {
    method,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    }
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  // Add cache-busting query parameter for GET requests
  const url = method === 'GET' ? `${endpoint}${endpoint.includes('?') ? '&' : '?'}_t=${Date.now()}` : endpoint;
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }
  
  if (response.status === 204) {
    return null;
  }

  const result = await response.json();
  return result.body ? JSON.parse(result.body) : result;
}

// Hello World API
export async function callHelloEndpoint() {
  try {
    return await callApi('/api/hello');
  } catch (error) {
    console.error('Error calling hello endpoint:', error);
    throw error;
  }
}

// Dataset APIs
export async function listDatasets() {
  try {
    return await callApi('/api/datasets');
  } catch (error) {
    console.error('Error listing datasets:', error);
    throw error;
  }
}

export async function createDataset(data: {
  name: string;
  description: string;
  s3_prefix: string;
}) {
  try {
    return await callApi('/api/datasets', 'POST', data);
  } catch (error) {
    console.error('Error creating dataset:', error);
    throw error;
  }
}

export async function getDataset(datasetId: string) {
  try {
    return await callApi(`/api/datasets/${datasetId}`);
  } catch (error) {
    console.error('Error getting dataset:', error);
    throw error;
  }
}

export async function updateDataset(datasetId: string, data: {
  name?: string;
  description?: string;
  s3_prefix?: string;
}) {
  try {
    return await callApi(`/api/datasets/${datasetId}`, 'PUT', data);
  } catch (error) {
    console.error('Error updating dataset:', error);
    throw error;
  }
}

export async function deleteDataset(datasetId: string) {
  try {
    return await callApi(`/api/datasets/${datasetId}`, 'DELETE');
  } catch (error) {
    console.error('Error deleting dataset:', error);
    throw error;
  }
}

// Model APIs
export async function listModels() {
  try {
    return await callApi('/api/models');
  } catch (error) {
    console.error('Error listing models:', error);
    throw error;
  }
}

export async function testModelConnection(modelId: string) {
  try {
    return await callApi(`/api/models/${modelId}/test-connection`, 'POST');
  } catch (error) {
    console.error('Error testing model connection:', error);
    throw error;
  }
}

export async function createModel(data: {
  name: string;
  model_endpoint: string;
  model_request_headers: string;
  default_prompt: string;
}) {
  try {
    return await callApi('/api/models', 'POST', data);
  } catch (error) {
    console.error('Error creating model:', error);
    throw error;
  }
}

export async function getModel(modelId: string) {
  try {
    return await callApi(`/api/models/${modelId}`);
  } catch (error) {
    console.error('Error getting model:', error);
    throw error;
  }
}

export async function updateModel(modelId: string, data: {
  name?: string;
  model_endpoint?: string;
  model_request_headers?: string;
  default_prompt?: string;
}) {
  try {
    return await callApi(`/api/models/${modelId}`, 'PUT', data);
  } catch (error) {
    console.error('Error updating model:', error);
    throw error;
  }
}

export async function deleteModel(modelId: string) {
  try {
    return await callApi(`/api/models/${modelId}`, 'DELETE');
  } catch (error) {
    console.error('Error deleting model:', error);
    throw error;
  }
}

// Labeling Task APIs
export async function listTasks() {
  try {
    return await callApi('/api/tasks');
  } catch (error) {
    console.error('Error listing tasks:', error);
    throw error;
  }
}

// Labeling Results APIs
export async function listLabelingResults() {
  try {
    return await callApi('/api/labeling-results');
  } catch (error) {
    console.error('Error listing labeling results:', error);
    throw error;
  }
}

export async function getLabelingResultsByTask(taskId: string) {
  try {
    return await callApi(`/api/labeling-results/${taskId}`);
  } catch (error) {
    console.error('Error getting labeling results by task:', error);
    throw error;
  }
}

export async function createTask(data: {
  name: string;
  type: string;
  dataset_id: string;
  frame_width: number;
  frame_interval: number;
  model_id: string;
  task_prompt: string;
  inputs_s3_prefix: string;
  outputs_s3_prefix: string;
}) {
  try {
    return await callApi('/api/tasks', 'POST', data);
  } catch (error) {
    console.error('Error creating task:', error);
    throw error;
  }
}

export async function getTask(taskId: string) {
  try {
    return await callApi(`/api/tasks/${taskId}`);
  } catch (error) {
    console.error('Error getting task:', error);
    throw error;
  }
}

export async function updateTask(taskId: string, data: {
  name?: string;
  type?: string;
  frame_width?: number;
  frame_interval?: number;
  model_id?: string;
  task_prompt?: string;
  inputs_s3_prefix?: string;
  outputs_s3_prefix?: string;
  task_status?: string;
}) {
  try {
    return await callApi(`/api/tasks/${taskId}`, 'PUT', data);
  } catch (error) {
    console.error('Error updating task:', error);
    throw error;
  }
}

export async function deleteTask(taskId: string) {
  try {
    return await callApi(`/api/tasks/${taskId}`, 'DELETE');
  } catch (error) {
    console.error('Error deleting task:', error);
    throw error;
  }
}

export async function getJsonlContent(outputFile: string) {
  try {
    return await callApi(`/api/labeling-task/jsonl-viewer?path=${encodeURIComponent(outputFile)}`);
  } catch (error) {
    console.error('Error getting jsonl content:', error);
    throw error;
  }
}

export async function listTasksByDataset(datasetId: string) {
  try {
    return await callApi(`/api/tasks/by-dataset/${datasetId}`);
  } catch (error) {
    console.error('Error listing tasks by dataset:', error);
    throw error;
  }
}

// Frame Extraction Batch Job API
export async function startFrameExtractionJob(params: {
  taskId: string;
}) {
  try {
    return await callApi('/api/batch/video-labeling', 'POST', params);
  } catch (error) {
    console.error('Error starting frame extraction job:', error);
    throw error;
  }
}

// Cosmos API functions
export async function enhanceSceneDescription(params: {
  scene_description: string;
  uuid?: string;
  SceneType: 'SingleView' | 'MultiView';
}) {
  try {
    return await callApi('/api/cosmos/enhance', 'POST', params);
  } catch (error) {
    console.error('Error enhancing scene description:', error);
    throw error;
  }
}

export async function getEnhanceTaskStatus(taskId: string) {
  try {
    return await callApi(`/api/cosmos/enhance-task/${taskId}`);
  } catch (error) {
    console.error('Error getting enhance task status:', error);
    throw error;
  }
}

export async function listScenes(limit?: number, nextToken?: string) {
  try {
    let url = '/api/cosmos/library';
    const params = [];
    if (limit) {
      params.push(`limit=${limit}`);
    }
    if (nextToken) {
      params.push(`nextToken=${encodeURIComponent(nextToken)}`);
    }
    if (params.length > 0) {
      url += `?${params.join('&')}`;
    }
    return await callApi(url);
  } catch (error) {
    console.error('Error listing scenes:', error);
    throw error;
  }
}

export async function getScene(uuid: string) {
  try {
    return await callApi(`/api/cosmos/library/${uuid}`);
  } catch (error) {
    console.error('Error getting scene:', error);
    throw error;
  }
}

export async function generateVideo(uuid: string) {
  try {
    return await callApi('/api/cosmos/generate', 'POST', { uuid });
  } catch (error) {
    console.error('Error generating video:', error);
    throw error;
  }
}

export async function getGenerationStatus(uuid: string) {
  try {
    return await callApi(`/api/cosmos/status/${uuid}`);
  } catch (error) {
    console.error('Error checking generation status:', error);
    throw error;
  }
}

export async function checkCosmosHealth() {
  try {
    return await callApi('/api/cosmos/health');
  } catch (error) {
    console.error('Error checking Cosmos health:', error);
    throw error;
  }
}
