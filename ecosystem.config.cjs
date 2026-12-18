module.exports = {
  apps: [
    {
      name: 'openfolio-api',
      script: 'dist/apps/api/src/index.js',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '512M',
      env: { NODE_ENV: 'production', CLEANUP_IN_API: 'false' },
    },
    {
      name: 'openfolio-cleanup',
      script: 'dist/apps/api/src/worker.js',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '256M',
      env: { NODE_ENV: 'production' },
    },
  ],
};
