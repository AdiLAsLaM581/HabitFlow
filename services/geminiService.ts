import { auth } from './firebase';

const readErrorMessage = async (response: Response, fallback: string): Promise<string> => {
  try {
    const data = await response.json();
    if (typeof data?.error === 'string' && data.error.trim().length > 0) {
      return data.error;
    }
  } catch {
    // Ignore JSON parsing errors for non-JSON responses
  }
  return fallback;
};

async function getAuthenticatedHeaders(): Promise<Record<string, string>> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to load AI insights.');
  }
  const token = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export const getDailyMotivation = async (habits: string[], streakCount: number): Promise<string> => {
  const headers = await getAuthenticatedHeaders();
  const response = await fetch('/api/gemini/motivation', {
    method: 'POST',
    headers,
    body: JSON.stringify({ habits, streakCount }),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response, 'Unable to load daily motivation.');
    throw new Error(message);
  }

  const data = await response.json();
  if (typeof data?.text !== 'string' || !data.text.trim()) {
    throw new Error('Received an empty response from the server.');
  }

  return data.text.trim();
};

export const getTaskAdvice = async (task: string): Promise<string> => {
  const headers = await getAuthenticatedHeaders();
  const response = await fetch('/api/gemini/task-advice', {
    method: 'POST',
    headers,
    body: JSON.stringify({ task }),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response, 'Unable to load task advice.');
    throw new Error(message);
  }

  const data = await response.json();
  if (typeof data?.text !== 'string' || !data.text.trim()) {
    throw new Error('Received an empty response from the server.');
  }

  return data.text.trim();
};
