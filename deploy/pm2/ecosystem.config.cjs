module.exports = {
  apps: [
    {
      name: 'app-api',
      cwd: '/srv/app/current/server',
      script: 'dist/main.js',
      node_args: '--env-file=/etc/app/api.env',
      exec_mode: 'fork',
      instances: 1,
      filter_env: true,
      pmx: false,
      exp_backoff_restart_delay: 100,
      max_memory_restart: '512M',
      kill_timeout: 35_000,
    },
  ],
};
