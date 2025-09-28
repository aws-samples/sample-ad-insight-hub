import React, { createContext, useContext, useReducer, useCallback } from 'react';
import { signOut } from '../config/auth';

interface User {
  id: string;
  email: string;
  name: string;
}

interface AppState {
  isAuthenticated: boolean;
  user: User | null;
  darkMode: boolean;
}

type AppAction =
  | { type: 'SET_AUTH'; payload: { isAuthenticated: boolean; user: User | null } }
  | { type: 'TOGGLE_DARK_MODE' };

interface AppContextType extends AppState {
  login: (user: User) => void;
  logout: () => Promise<void>;
  toggleDarkMode: () => void;
}

const initialState: AppState = {
  isAuthenticated: false,
  user: null,
  darkMode: window.matchMedia('(prefers-color-scheme: dark)').matches,
};

const AppContext = createContext<AppContextType | undefined>(undefined);

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_AUTH':
      return {
        ...state,
        isAuthenticated: action.payload.isAuthenticated,
        user: action.payload.user,
      };
    case 'TOGGLE_DARK_MODE':
      return {
        ...state,
        darkMode: !state.darkMode,
      };
    default:
      return state;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, initialState);

  const login = useCallback((user: AppState['user']) => {
    dispatch({ type: 'SET_AUTH', payload: { isAuthenticated: true, user } });
  }, []);

  const logout = useCallback(async () => {
    try {
      // Call AWS Cognito signOut function
      await signOut();
      
      // Remove token from localStorage
      localStorage.removeItem('token');
      
      // Update application state
      dispatch({ type: 'SET_AUTH', payload: { isAuthenticated: false, user: null } });
    } catch (error) {
      console.error('Error during logout:', error);
      // Still update application state even if there's an error
      dispatch({ type: 'SET_AUTH', payload: { isAuthenticated: false, user: null } });
    }
  }, []);

  const toggleDarkMode = useCallback(() => {
    dispatch({ type: 'TOGGLE_DARK_MODE' });
  }, []);

  const value = {
    ...state,
    login,
    logout,
    toggleDarkMode,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}

export default AppContext;
