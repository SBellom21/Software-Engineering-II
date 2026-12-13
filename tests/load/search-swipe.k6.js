import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: 50 },
    { duration: '30s', target: 200 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<2000'], // RNF-01: p95 < 2s
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.API_BASE_URL || 'http://localhost:3000/api/v1';
const TOKEN = __ENV.ACCESS_TOKEN || '';

export default function () {
  const headers = {
    Authorization: `Bearer ${TOKEN}`,
    'Content-Type': 'application/json',
  };

  const searchRes = http.get(`${BASE_URL}/properties/search?limit=20`, { headers });
  check(searchRes, { 'search 200': (r) => r.status === 200 });

  const swipeRes = http.get(`${BASE_URL}/properties/swipe-feed?limit=20`, { headers });
  check(swipeRes, { 'swipe-feed 200': (r) => r.status === 200 });

  sleep(1);
}
