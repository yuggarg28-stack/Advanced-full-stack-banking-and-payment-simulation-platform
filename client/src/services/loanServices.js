// services/loanService.js
import axios from 'axios';

export const fetchLoanData = async () => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(`${backendUrl}/loan-data`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    return response.data.loans;
  } catch (error) {
    console.error('Error fetching loan data:', error);
    
  }
};

export const fetchUserData = async () => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(`${backendUrl}/user-data`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    return response.data;
  } catch (error) {
    console.error('Error fetching user data:', error);
    return null;
  }
};

export const sendTransfer = async ({ receiverEmail, amount, note }) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  const response = await axios.post(
    `${backendUrl}/transfer`,
    { receiverEmail, amount, note },
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );
  return response.data;
};

export const deposit = async (amount) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  const response = await axios.post(
    `${backendUrl}/deposit`,
    { amount },
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );
  return response.data;
};

export const withdraw = async (amount) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  const response = await axios.post(
    `${backendUrl}/withdraw`,
    { amount },
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );
  return response.data;
};

export const fetchTransfers = async (page = 1, limit = 50) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(`${backendUrl}/transfers?page=${page}&limit=${limit}`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    return response.data;
  } catch (error) {
    console.error('Error fetching transfers:', error);
    return { transfers: [], pagination: null };
  }
};

export const fetchLedger = async (page = 1, limit = 50) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(`${backendUrl}/ledger?page=${page}&limit=${limit}`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    return response.data;
  } catch (error) {
    console.error('Error fetching ledger:', error);
    return { transactions: [], pagination: null };
  }
};

export const verifyLedger = async () => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  const response = await axios.get(`${backendUrl}/ledger/verify`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  return response.data;
};

export const fetchFraudRings = async () => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(`${backendUrl}/admin/fraud-rings`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    return response.data;
  } catch (error) {
    console.error('Error fetching fraud rings:', error);
    throw error;
  }
};

export const fetchDuplicates = async () => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(`${backendUrl}/admin/duplicates`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    return response.data;
  } catch (error) {
    console.error('Error fetching duplicates:', error);
    throw error;
  }
};

export const fetchCustomerIndex = async (email) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(
      `${backendUrl}/admin/customer-index/${encodeURIComponent(email)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );
    return response.data;
  } catch (error) {
    console.error('Error fetching customer index:', error);
    throw error;
  }
};

export const fetchAccountLink = async (from, to) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(
      `${backendUrl}/admin/account-link?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );
    return response.data;
  } catch (error) {
    console.error('Error fetching account link:', error);
    throw error;
  }
};

export const fetchTopLoans = async (k = 10) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  try {
    const response = await axios.get(`${backendUrl}/admin/top-loans?k=${k}`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    return response.data;
  } catch (error) {
    console.error('Error fetching top loans:', error);
    throw error;
  }
};

export const createPayment = async ({ amount, currency = 'INR', reference = '', idempotencyKey }) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  const response = await axios.post(`${backendUrl}/payments`, { amount, currency, reference }, {
    headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': idempotencyKey }
  });
  return response.data;
};

export const updatePaymentStatus = async (paymentId, status) => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  const response = await axios.patch(`${backendUrl}/payments/${paymentId}`, { status }, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return response.data;
};

export const fetchPayments = async () => {
  const backendUrl = process.env.REACT_APP_BACKEND_URL || '/api';
  const token = localStorage.getItem('token');
  const response = await axios.get(`${backendUrl}/payments`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return response.data;
};
