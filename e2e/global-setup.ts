import net from 'net';

function startTcpForwarder(listenPort: number, targetHost: string, targetPort: number): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const server = net.createServer((clientSocket) => {
      const upstream = net.connect(targetPort, targetHost);
      clientSocket.pipe(upstream);
      upstream.pipe(clientSocket);
      clientSocket.on('error', () => upstream.destroy());
      upstream.on('error', () => clientSocket.destroy());
    });
    server.on('error', reject);
    server.listen(listenPort, '127.0.0.1', () => resolve(server));
  });
}

export default async function globalSetup() {
  if (process.env.E2E_DOCKER_PROXY !== '1') {
    return;
  }

  const frontendProxy = await startTcpForwarder(5173, 'frontend', 80);
  const backendProxy = await startTcpForwarder(4000, 'backend', 4000);

  return async () => {
    await new Promise<void>((r) => frontendProxy.close(() => r()));
    await new Promise<void>((r) => backendProxy.close(() => r()));
  };
}
