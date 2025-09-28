import { useState, useEffect } from 'react';
import {
  Container, Header, SpaceBetween, FormField, Textarea,
  Button, RadioGroup, Box, Tabs,
  Alert, StatusIndicator, ColumnLayout,
  ExpandableSection, Select, SelectProps
} from '@cloudscape-design/components';
import { enhanceSceneDescription, generateVideo, getGenerationStatus, listScenes, getEnhanceTaskStatus } from '../../api/lambda';
import { v4 as uuidv4 } from 'uuid';

interface Scene {
  uuid: string;
  scene_description: string;
  SceneType: 'SingleView' | 'MultiView';
  update_time?: string;
  generation_status?: string;
  video_link?: string;
  PROMPT_FRONT?: string;
  PROMPT_FRONT_LEFT?: string;
  PROMPT_FRONT_RIGHT?: string;
  PROMPT_BACK?: string;
  PROMPT_BACK_LEFT?: string;
  PROMPT_BACK_RIGHT?: string;
  raw_response?: string;
  [key: string]: string | undefined;  // Index signature for dynamic field access
}

function CosmosPage() {
  // Form State
  const [sceneDescription, setSceneDescription] = useState('');
  const [sceneType, setSceneType] = useState<'SingleView' | 'MultiView'>('SingleView');
  const [loading, setLoading] = useState(false);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  
  // Enhanced Scene State
  const [enhancedScene, setEnhancedScene] = useState<Scene | null>(null);
  
  // Async Enhancement State
  const [enhanceTaskStatus, setEnhanceTaskStatus] = useState<string | null>(null);
  const [enhancePollingInterval, setEnhancePollingInterval] = useState<NodeJS.Timeout | null>(null);
  
  // Scene Library State
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [selectedSceneUuid, setSelectedSceneUuid] = useState<string | null>(null);
  const [selectedScene, setSelectedScene] = useState<Scene | null>(null);
  const [sceneOptions, setSceneOptions] = useState<SelectProps.Option[]>([]);
  
  // Video Generation State - Create Tab
  const [createGenerationLoading, setCreateGenerationLoading] = useState(false);
  const [createGenerationStatus, setCreateGenerationStatus] = useState<string | null>(null);
  const [createVideoUrl, setCreateVideoUrl] = useState<string | null>(null);
  const [createPollingInterval, setCreatePollingInterval] = useState<NodeJS.Timeout | null>(null);
  
  // Video Generation State - Library Tab
  const [libraryGenerationLoading, setLibraryGenerationLoading] = useState(false);
  const [libraryGenerationStatus, setLibraryGenerationStatus] = useState<string | null>(null);
  const [libraryVideoUrl, setLibraryVideoUrl] = useState<string | null>(null);
  const [libraryPollingInterval, setLibraryPollingInterval] = useState<NodeJS.Timeout | null>(null);
  
  const [activeTab, setActiveTab] = useState('create');

  // Load scenes for the library on initial render
  useEffect(() => {
    loadScenes();
  }, []);

  // Convert library scenes to dropdown options
  useEffect(() => {
    const options = scenes.map(scene => {
      // Add safety check for scene_description
      const description = scene.scene_description || 'No description available';
      return {
        value: scene.uuid,
        label: `${description.substring(0, 50)}${description.length > 50 ? '...' : ''}`
      };
    });
    setSceneOptions(options);
  }, [scenes]);

  // Update selected scene when uuid changes
  useEffect(() => {
    if (selectedSceneUuid) {
      const scene = scenes.find(s => s.uuid === selectedSceneUuid);
      if (scene) {
        setSelectedScene(scene);
        // If there's a video_link, set it
        if (scene.video_link) {
          setLibraryVideoUrl(scene.video_link);
        } else {
          setLibraryVideoUrl(null);
        }
        
        // If the scene is in generating status, start polling
        if (scene.generation_status === 'Generating' || 
            scene.generation_status === 'Translating' || 
            scene.generation_status === 'Waiting' || 
            scene.generation_status === 'Uploading') {
          setLibraryGenerationStatus(scene.generation_status);
          startLibraryPolling(scene.uuid);
        } else {
          setLibraryGenerationStatus(scene.generation_status || null);
        }
      }
    } else {
      setSelectedScene(null);
      setLibraryVideoUrl(null);
      setLibraryGenerationStatus(null);
    }
  }, [selectedSceneUuid, scenes]);

  // Cleanup polling intervals on unmount
  useEffect(() => {
    return () => {
      if (createPollingInterval) {
        clearInterval(createPollingInterval);
      }
      if (libraryPollingInterval) {
        clearInterval(libraryPollingInterval);
      }
      if (enhancePollingInterval) {
        clearInterval(enhancePollingInterval);
      }
    };
  }, [createPollingInterval, libraryPollingInterval, enhancePollingInterval]);

  // Helper function to process raw_response from API
  const processRawResponse = (scene: Scene): Scene => {
    // If there's no raw_response, return the scene as is
    if (!scene.raw_response) return scene;
    
    const processedScene = { ...scene };
    const rawResponse = scene.raw_response;  // Store in local variable to avoid TypeScript warnings
    
    // Extract PROMPT_FRONT from raw_response
    const promptFrontMatch = rawResponse.match(/PROMPT_FRONT\s*=\s*"([^"]*)"/);
    if (promptFrontMatch && promptFrontMatch[1]) {
      processedScene.PROMPT_FRONT = promptFrontMatch[1];
    }
    
    // For MultiView, extract other views if they exist
    if (scene.SceneType === 'MultiView') {
      const viewFields = [
        'PROMPT_FRONT_LEFT',
        'PROMPT_FRONT_RIGHT',
        'PROMPT_BACK',
        'PROMPT_BACK_LEFT',
        'PROMPT_BACK_RIGHT'
      ];
      
      viewFields.forEach(field => {
        const match = rawResponse.match(new RegExp(`${field}\\s*=\\s*"([^"]*)"`));
        if (match && match[1]) {
          processedScene[field] = match[1];
        }
      });
    }
    
    return processedScene;
  };

  const loadScenes = async () => {
    try {
      setLibraryLoading(true);
      const result = await listScenes();
      if (result && result.data) {
        // Process each scene that has a raw_response
        const processedScenes = result.data.map(processRawResponse);
        setScenes(processedScenes);
      }
    } catch (error) {
      console.error('Error loading scenes:', error);
    } finally {
      setLibraryLoading(false);
    }
  };

  const handleEnhanceScene = async () => {
    if (!sceneDescription.trim()) {
      setEnhanceError('Scene description cannot be empty');
      return;
    }

    try {
      setLoading(true);
      setEnhanceError(null);
      setEnhancedScene(null);
      setEnhanceTaskStatus(null);
      
      const params = {
        scene_description: sceneDescription,
        uuid: uuidv4(),
        SceneType: sceneType
      };
      
      const result = await enhanceSceneDescription(params);
      
      // Make sure we have a result before proceeding
      if (!result) {
        throw new Error('Empty response from enhance API');
      }
      
      // The API now returns task information instead of direct result
      if (result.task_id) {
        setEnhanceTaskStatus(result.status);
        
        // Start polling for task status
        startEnhancePolling(result.task_id);
      } else {
        throw new Error('No task ID returned from enhance API');
      }
      
    } catch (error) {
      console.error('Error enhancing scene:', error);
      setEnhanceError('Failed to enhance scene description. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Handle video generation in Create tab
  const handleCreateGenerateVideo = async (uuid: string) => {
    try {
      setCreateGenerationLoading(true);
      setCreateError(null);
      
      await generateVideo(uuid);
      
      // Start polling for status
      setCreateGenerationStatus('Submitted');
      startCreatePolling(uuid);
      
    } catch (error) {
      console.error('Error generating video:', error);
      setCreateError('Failed to generate video. Please try again.');
    } finally {
      setCreateGenerationLoading(false);
    }
  };

  // Handle video generation in Library tab
  const handleLibraryGenerateVideo = async (uuid: string) => {
    try {
      setLibraryGenerationLoading(true);
      setCreateError(null);
      
      await generateVideo(uuid);
      
      // Start polling for status
      setLibraryGenerationStatus('Submitted');
      startLibraryPolling(uuid);
      
    } catch (error) {
      console.error('Error generating video:', error);
      setCreateError('Failed to generate video. Please try again.');
    } finally {
      setLibraryGenerationLoading(false);
    }
  };

  const startCreatePolling = (uuid: string) => {
    // Clear any existing polling interval
    if (createPollingInterval) {
      clearInterval(createPollingInterval);
    }
    
    // Set up new polling interval
    const interval = setInterval(async () => {
      try {
        const status = await getGenerationStatus(uuid);
        
        // Check if status exists before using it
        if (!status) {
          console.error('No status returned from getGenerationStatus');
          return;
        }
        
        // Update status with fallback if generation_status is missing
        setCreateGenerationStatus(status.generation_status || 'Unknown');
        
        // If video is finished or failed, stop polling
        if (status.generation_status === 'Finished') {
          clearInterval(interval);
          setCreatePollingInterval(null);
          
          // Set video URL
          if (status.video_link) {
            setCreateVideoUrl(status.video_link);
          }
          
          // Refresh scenes
          loadScenes();
        } else if (status.generation_status === 'Failed') {
          clearInterval(interval);
          setCreatePollingInterval(null);
          setCreateError('Video generation failed. Please try again.');
        }
      } catch (error) {
        console.error('Error checking status:', error);
      }
    }, 5000);
    
    setCreatePollingInterval(interval);
  };

  const startLibraryPolling = (uuid: string) => {
    // Clear any existing polling interval
    if (libraryPollingInterval) {
      clearInterval(libraryPollingInterval);
    }
    
    // Set up new polling interval
    const interval = setInterval(async () => {
      try {
        const status = await getGenerationStatus(uuid);
        
        // Check if status exists before using it
        if (!status) {
          console.error('No status returned from getGenerationStatus');
          return;
        }
        
        // Update status with fallback if generation_status is missing
        setLibraryGenerationStatus(status.generation_status || 'Unknown');
        
        // If video is finished or failed, stop polling
        if (status.generation_status === 'Finished') {
          clearInterval(interval);
          setLibraryPollingInterval(null);
          
          // Set video URL
          if (status.video_link) {
            setLibraryVideoUrl(status.video_link);
          }
          
          // Refresh scenes
          loadScenes();
        } else if (status.generation_status === 'Failed') {
          clearInterval(interval);
          setLibraryPollingInterval(null);
          setCreateError('Video generation failed. Please try again.');
        }
      } catch (error) {
        console.error('Error checking status:', error);
      }
    }, 5000);
    
    setLibraryPollingInterval(interval);
  };

  const startEnhancePolling = (taskId: string) => {
    // Clear any existing polling interval
    if (enhancePollingInterval) {
      clearInterval(enhancePollingInterval);
    }
    
    // Set up new polling interval
    const interval = setInterval(async () => {
      try {
        const taskStatus = await getEnhanceTaskStatus(taskId);
        
        // Check if status exists before using it
        if (!taskStatus) {
          console.error('No status returned from getEnhanceTaskStatus');
          return;
        }
        
        // Update status
        setEnhanceTaskStatus(taskStatus.status);
        
        // If task is completed, stop polling and process result
        if (taskStatus.status === 'completed') {
          clearInterval(interval);
          setEnhancePollingInterval(null);
          
          // Process the result
          if (taskStatus.result) {
            const result = taskStatus.result;
            
            // Process the raw_response if it exists
            let processedResult = { ...result };
            if (result.raw_response && typeof result.raw_response === 'string') {
              // The raw_response might contain "PROMPT_FRONT = \"text\"" format
              const promptFrontMatch = result.raw_response.match(/PROMPT_FRONT\s*=\s*"([^"]*)"/);
              if (promptFrontMatch && promptFrontMatch[1]) {
                processedResult.PROMPT_FRONT = promptFrontMatch[1];
              }
              
              // For MultiView, extract other views if they exist
              if (taskStatus.scene_type === 'MultiView') {
                const viewFields = [
                  'PROMPT_FRONT_LEFT',
                  'PROMPT_FRONT_RIGHT',
                  'PROMPT_BACK',
                  'PROMPT_BACK_LEFT',
                  'PROMPT_BACK_RIGHT'
                ];
                
                viewFields.forEach(field => {
                  const match = result.raw_response.match(new RegExp(`${field}\\s*=\\s*"([^"]*)"`));
                  if (match && match[1]) {
                    processedResult[field] = match[1];
                  }
                });
              }
            }
            
            // Create scene object with safe fallbacks
            const enhancedScene: Scene = {
              uuid: taskStatus.scene_uuid,
              scene_description: taskStatus.scene_description,
              SceneType: taskStatus.scene_type as 'SingleView' | 'MultiView',
              ...processedResult
            };
            
            setEnhancedScene(enhancedScene);
            
            // Refresh the scene library
            loadScenes();
          }
        } else if (taskStatus.status === 'failed') {
          clearInterval(interval);
          setEnhancePollingInterval(null);
          setEnhanceError(taskStatus.error_message || 'Enhancement task failed. Please try again.');
        }
      } catch (error) {
        console.error('Error checking enhance task status:', error);
      }
    }, 2000); // Poll every 2 seconds
    
    setEnhancePollingInterval(interval);
  };

  const handleSelectScene = (option: SelectProps.Option | null) => {
    if (option) {
      setSelectedSceneUuid(option.value as string);
    } else {
      setSelectedSceneUuid(null);
    }
  };

  const renderVideoPlayer = (url: string, type: 'SingleView' | 'MultiView') => {
    if (!url) return null;
    
    return (
      <Box padding="m">
        <video 
          controls 
          style={{ 
            maxWidth: '100%',
            width: '100%',
            maxHeight: type === 'MultiView' ? '600px' : '400px'
          }}
          src={`https://${url}`}
        />
      </Box>
    );
  };

  const renderStatusIndicator = (status: string | null | undefined) => {
    if (!status) return <StatusIndicator type="stopped">Not Started</StatusIndicator>;
    
    switch (status) {
      case 'Translating':
        return <StatusIndicator type="in-progress">Translating</StatusIndicator>;
      case 'Waiting':
        return <StatusIndicator type="pending">Waiting in Queue</StatusIndicator>;
      case 'Generating':
        return <StatusIndicator type="in-progress">Generating Video</StatusIndicator>;
      case 'Uploading':
        return <StatusIndicator type="in-progress">Uploading</StatusIndicator>;
      case 'Finished':
        return <StatusIndicator type="success">Finished</StatusIndicator>;
      case 'Failed':
        return <StatusIndicator type="error">Failed</StatusIndicator>;
      default:
        return <StatusIndicator type="pending">{status}</StatusIndicator>;
    }
  };

  const renderEnhanceStatusIndicator = (status: string | null | undefined) => {
    if (!status) return <StatusIndicator type="stopped">Not Started</StatusIndicator>;
    
    switch (status) {
      case 'pending':
        return <StatusIndicator type="pending">Pending</StatusIndicator>;
      case 'processing':
        return <StatusIndicator type="in-progress">Processing</StatusIndicator>;
      case 'completed':
        return <StatusIndicator type="success">Completed</StatusIndicator>;
      case 'failed':
        return <StatusIndicator type="error">Failed</StatusIndicator>;
      default:
        return <StatusIndicator type="pending">{status}</StatusIndicator>;
    }
  };

  const renderPrompts = (scene: Scene | null) => {
    if (!scene) return null;

    if (!scene.PROMPT_FRONT) {
      return <Box padding="s">No enhanced description available</Box>;
    }

    if (scene.SceneType === 'SingleView') {
      return (
        <ExpandableSection header="Enhanced Scene Description">
          <Box padding="s">{scene.PROMPT_FRONT || 'No description available'}</Box>
        </ExpandableSection>
      );
    }

    return (
      <ExpandableSection header="Enhanced Scene Descriptions (All Views)">
        <SpaceBetween direction="vertical" size="s">
          <ColumnLayout columns={1} variant="text-grid">
            <div>
              <Box variant="awsui-key-label">Front View</Box>
              <Box variant="p">{scene.PROMPT_FRONT || 'No description available'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Front Left View</Box>
              <Box variant="p">{scene.PROMPT_FRONT_LEFT || 'No description available'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Front Right View</Box>
              <Box variant="p">{scene.PROMPT_FRONT_RIGHT || 'No description available'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Back View</Box>
              <Box variant="p">{scene.PROMPT_BACK || 'No description available'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Back Left View</Box>
              <Box variant="p">{scene.PROMPT_BACK_LEFT || 'No description available'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Back Right View</Box>
              <Box variant="p">{scene.PROMPT_BACK_RIGHT || 'No description available'}</Box>
            </div>
          </ColumnLayout>
        </SpaceBetween>
      </ExpandableSection>
    );
  };

  return (
    <Container>
      <SpaceBetween size="l">
        <Header 
          variant="h1" 
          actions={
            <Button onClick={loadScenes}>Refresh</Button>
          }
        >
          Cosmos Scene Generation
        </Header>
        
        <Tabs
          activeTabId={activeTab}
          onChange={({ detail }) => setActiveTab(detail.activeTabId)}
          tabs={[
            {
              id: 'create',
              label: 'Create New Scene',
              content: (
                <SpaceBetween size="l">
                  {enhanceError && (
                    <Alert type="error" dismissible onDismiss={() => setEnhanceError(null)}>
                      {enhanceError}
                    </Alert>
                  )}
                  
                  <FormField label="Scene Description" description="Describe the scene you want to generate">
                    <Textarea
                      value={sceneDescription}
                      onChange={({ detail }) => setSceneDescription(detail.value)}
                      placeholder="Enter a detailed description of the scene..."
                      rows={5}
                    />
                  </FormField>
                  
                  <FormField label="Scene Type">
                    <RadioGroup
                      items={[
                        { value: 'SingleView', label: 'Single View' },
                        { value: 'MultiView', label: 'Multi View (Six Perspectives)' }
                      ]}
                      value={sceneType}
                      onChange={({ detail }) => setSceneType(detail.value as 'SingleView' | 'MultiView')}
                    />
                  </FormField>
                  
                  <Box textAlign="right">
                    <Button 
                      variant="primary" 
                      loading={loading}
                      onClick={handleEnhanceScene}
                      disabled={enhanceTaskStatus === 'pending' || enhanceTaskStatus === 'processing'}
                    >
                      Enhance Scene Description
                    </Button>
                  </Box>
                  
                  {enhanceTaskStatus && (
                    <Box padding="m">
                      <Header variant="h3">Enhancement Status: {renderEnhanceStatusIndicator(enhanceTaskStatus)}</Header>
                    </Box>
                  )}
                  
                  {enhancedScene && (
                    <Box>
                      <Header variant="h3">Enhanced Scene</Header>
                      
                      {renderPrompts(enhancedScene)}
                      
                      <Box textAlign="right" margin={{ top: 'l' }}>
                        <Button
                          variant="primary"
                          loading={createGenerationLoading}
                          onClick={() => handleCreateGenerateVideo(enhancedScene.uuid)}
                        >
                          Generate Video
                        </Button>
                      </Box>
                      
                      {createError && (
                        <Alert type="error" dismissible onDismiss={() => setCreateError(null)}>
                          {createError}
                        </Alert>
                      )}
                      
                      {createGenerationStatus && (
                        <Box padding="m">
                          <Header variant="h3">Generation Status: {renderStatusIndicator(createGenerationStatus)}</Header>
                        </Box>
                      )}
                      
                      {createVideoUrl && (
                        <>
                          <Header variant="h3">Generated Video</Header>
                          {renderVideoPlayer(createVideoUrl, enhancedScene.SceneType)}
                        </>
                      )}
                    </Box>
                  )}
                </SpaceBetween>
              )
            },
            {
              id: 'library',
              label: 'Scene Library',
              content: (
                <SpaceBetween size="l">
                  <FormField label="Select a scene">
                    <Select
                      selectedOption={
                        selectedSceneUuid
                          ? sceneOptions.find(option => option.value === selectedSceneUuid) || null
                          : null
                      }
                      onChange={({ detail }) => handleSelectScene(detail.selectedOption)}
                      options={sceneOptions}
                      placeholder="Choose a scene"
                      empty="No scenes available"
                      loadingText="Loading scenes..."
                      statusType={libraryLoading ? 'loading' : 'finished'}
                    />
                  </FormField>
                  
                  {selectedScene && (
                    <SpaceBetween size="m">
                      <Header variant="h3">Scene Details</Header>
                      
                      <ColumnLayout columns={2} variant="text-grid">
                        <div>
                          <Box variant="awsui-key-label">Scene Type</Box>
                          <Box variant="p">{selectedScene.SceneType || 'Unknown'}</Box>
                        </div>
                        
                        <div>
                          <Box variant="awsui-key-label">Last Updated</Box>
                          <Box variant="p">{selectedScene.update_time || 'N/A'}</Box>
                        </div>
                        
                        <div>
                          <Box variant="awsui-key-label">Original Description</Box>
                          <Box variant="p">{selectedScene.scene_description || 'No description available'}</Box>
                        </div>
                        
                        <div>
                          <Box variant="awsui-key-label">Generation Status</Box>
                          <Box variant="p">{renderStatusIndicator(selectedScene.generation_status)}</Box>
                        </div>
                      </ColumnLayout>
                      
                      {renderPrompts(selectedScene)}
                      
                      {!selectedScene.video_link && !libraryGenerationLoading && (
                        <Box textAlign="right">
                          <Button
                            variant="primary"
                            loading={libraryGenerationLoading}
                            onClick={() => handleLibraryGenerateVideo(selectedScene.uuid)}
                            disabled={selectedScene.generation_status === 'Generating' || 
                                    selectedScene.generation_status === 'Waiting' ||
                                    selectedScene.generation_status === 'Translating' ||
                                    selectedScene.generation_status === 'Uploading'}
                          >
                            Generate Video
                          </Button>
                        </Box>
                      )}
                      
                      {libraryGenerationStatus && (
                        <Box padding="m">
                          <Header variant="h3">Generation Status: {renderStatusIndicator(libraryGenerationStatus)}</Header>
                        </Box>
                      )}
                      
                      {(selectedScene.video_link || libraryVideoUrl) && (
                        <>
                          <Header variant="h3">Generated Video</Header>
                          {renderVideoPlayer(selectedScene.video_link || libraryVideoUrl || '', selectedScene.SceneType)}
                        </>
                      )}
                    </SpaceBetween>
                  )}
                </SpaceBetween>
              )
            }
          ]}
        />
      </SpaceBetween>
    </Container>
  );
}

export default CosmosPage;
