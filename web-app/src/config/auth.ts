import { Amplify, Auth } from 'aws-amplify';

export function configureAuth(
  userPoolId: string,
  userPoolWebClientId: string,
  region: string
) {
  Amplify.configure({
    Auth: {
      region,
      userPoolId,
      userPoolWebClientId,
    }
  });
}

export async function signIn(username: string, password: string) {
  try {
    const user = await Auth.signIn(username, password);
    const session = await Auth.currentSession();
    return {
      token: session.getIdToken().getJwtToken(),
      user: {
        id: user.attributes.sub,
        email: user.attributes.email,
        name: user.attributes.email.split('@')[0],
      },
    };
  } catch (error) {
    console.error('Error signing in:', error);
    throw error;
  }
}

export async function signOut() {
  try {
    await Auth.signOut();
  } catch (error) {
    console.error('Error signing out:', error);
    throw error;
  }
}

export async function getCurrentSession() {
  try {
    const session = await Auth.currentSession();
    return session.getIdToken().getJwtToken();
  } catch (error) {
    console.error('Error getting current session:', error);
    return null;
  }
}
