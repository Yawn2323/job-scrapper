import { searchJobs } from '../../server/src/server.js';

export default async (request: Request) => {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/.netlify\/functions\/api/, '').replace(/^\/api/, '');

  if (request.method !== 'GET') {
    return Response.json({ message: 'Method not allowed.' }, { status: 405 });
  }

  if (path === '/health') {
    return Response.json({ ok: true, service: 'Angular Job Hunter API' });
  }

  if (path === '/jobs') {
    try {
      return Response.json(await searchJobs(url.searchParams));
    } catch (error) {
      console.error(error);
      return Response.json({ message: 'Could not search jobs.' }, { status: 500 });
    }
  }

  return Response.json({ message: 'Not found.' }, { status: 404 });
};
