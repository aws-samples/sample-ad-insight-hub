import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signIn } from '../../config/auth';
import { useApp } from '../../context/AppContext';
import Container from "@cloudscape-design/components/container";
import SpaceBetween from "@cloudscape-design/components/space-between";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Button from "@cloudscape-design/components/button";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Header from "@cloudscape-design/components/header";

function Login() {
  const navigate = useNavigate();
  const { login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (!email || !password) {
        throw new Error('Please enter email and password');
      }

      const result = await signIn(email, password);
      localStorage.setItem('token', result.token);
      login(result.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to login');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Box margin={{ vertical: "xxxl" }} padding={{ horizontal: "s" }}>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <div style={{ width: "100%", maxWidth: "400px" }}>
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h1"
              description="Sign in to your account"
            >
              Ad Insight Hub
            </Header>
          }
        >
          {error && (
            <Alert type="error">
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit}>
            <SpaceBetween size="l">
              <FormField
                label="Email Address"
                controlId="email"
              >
                <Input
                  type="email"
                  controlId="email"
                  value={email}
                  onChange={event => setEmail(event.detail.value)}
                  disabled={isLoading}
                  autoFocus
                />
              </FormField>

              <FormField
                label="Password"
                controlId="password"
              >
                <Input
                  type="password"
                  controlId="password"
                  value={password}
                  onChange={event => setPassword(event.detail.value)}
                  disabled={isLoading}
                />
              </FormField>

              <Button
                variant="primary"
                formAction="submit"
                loading={isLoading}
                fullWidth
              >
                Sign In
              </Button>
            </SpaceBetween>
          </form>
        </Container>
      </SpaceBetween>
        </div>
      </div>
    </Box>
  );
}

export default Login;
