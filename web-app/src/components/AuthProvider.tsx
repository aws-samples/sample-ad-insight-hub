import { useEffect } from 'react';
import { configureAuth } from '../config/auth';

interface AuthProviderProps {
  children: React.ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  useEffect(() => {
    // Get Cognito configuration from environment variables
    const userPoolId = import.meta.env.VITE_USER_POOL_ID;
    const userPoolWebClientId = import.meta.env.VITE_USER_POOL_CLIENT_ID;
    const region = import.meta.env.VITE_AWS_REGION;

    if (!userPoolId || !userPoolWebClientId || !region) {
      console.error('Missing required Cognito configuration');
      return;
    }

    configureAuth(userPoolId, userPoolWebClientId, region);
  }, []);

  return <>{children}</>;
}
