"use client";

import { createAuthClient } from "better-auth/react";

/** 管理画面ログイン用（同一オリジンの /api/auth を利用） */
export const authClient = createAuthClient();
