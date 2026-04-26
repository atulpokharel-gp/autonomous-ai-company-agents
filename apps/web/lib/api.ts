import axios from "axios";

export const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
export const api = axios.create({ baseURL: API });
