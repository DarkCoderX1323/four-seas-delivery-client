import test from "node:test";
import assert from "node:assert/strict";
import { calculateOrderTotals, ALLOWED_TRANSITIONS } from "../src/services/order.service";
import { OPS_THRESHOLDS, verifyBackupSnapshotIntegrity } from "../src/repositories/ops.repository";
import { createHash } from "node:crypto";
import { createRateLimiter } from "../src/middleware/rateLimit.middleware";
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
  signAuthToken
} from "../src/middleware/auth.middleware";
import type { Response } from "express";

function createMockResponse() {
  const res: {
    statusCode: number;
    body: unknown;
    status: (code: number) => typeof res;
    json: (data: unknown) => typeof res;
  } = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: unknown) {
      this.body = data;
      return this;
    }
  };
  return res;
}

test("calculateOrderTotals calcula subtotal, costo de envío y total según zona", () => {
  const result = calculateOrderTotals(
    [
      { precio: 15, cantidad: 2 },
      { precio: 19, cantidad: 1 }
    ],
    { nombre: "San Borja (Sede Principal)", tarifa: 4, pedidoMinimo: 20, activa: true },
    80
  );

  assert.equal(result.subtotal, 49);
  assert.equal(result.costoEnvio, 4);
  assert.equal(result.total, 53);
});

test("calculateOrderTotals aplica envío gratis cuando alcanza el umbral configurado", () => {
  const result = calculateOrderTotals(
    [{ precio: 20, cantidad: 4 }],
    { nombre: "San Isidro", tarifa: 5.5, pedidoMinimo: 25, activa: true },
    80
  );

  assert.equal(result.subtotal, 80);
  assert.equal(result.costoEnvio, 0);
  assert.equal(result.total, 80);
});

test("calculateOrderTotals rechaza pedidos debajo del mínimo o en zona inactiva", () => {
  assert.throws(
    () =>
      calculateOrderTotals(
        [{ precio: 15, cantidad: 1 }],
        { nombre: "Miraflores", tarifa: 5.5, pedidoMinimo: 30, activa: true },
        80
      ),
    /pedido mínimo/i
  );

  assert.throws(
    () =>
      calculateOrderTotals(
        [{ precio: 35, cantidad: 1 }],
        { nombre: "Surco", tarifa: 6, pedidoMinimo: 30, activa: false },
        80
      ),
    /cobertura activa/i
  );
});

test("ALLOWED_TRANSITIONS incluye únicamente los estados operativos permitidos", () => {
  assert.deepEqual(ALLOWED_TRANSITIONS, [
    "EN_PREPARACION",
    "LISTO_PARA_ENTREGA",
    "EN_CAMINO",
    "CANCELADO"
  ]);
});

test("requireAuth y requireRole validan JWT y control de acceso por rol", () => {
  const token = signAuthToken({
    idUsuario: "1",
    nombreUsuario: "admin",
    nombreCompleto: "Administrador General",
    rol: "ADMINISTRADOR"
  });

  // 1. Sin token -> 401
  const reqNoAuth = { headers: {} } as AuthenticatedRequest;
  const resNoAuth = createMockResponse();
  let nextCalled = false;
  requireAuth(reqNoAuth, resNoAuth as unknown as Response, () => {
    nextCalled = true;
  });
  assert.equal(resNoAuth.statusCode, 401);
  assert.equal(nextCalled, false);

  // 2. Token válido -> asigna authUser
  const reqAuth = {
    headers: { authorization: `Bearer ${token}` }
  } as AuthenticatedRequest;
  const resAuth = createMockResponse();
  let authNext = false;
  requireAuth(reqAuth, resAuth as unknown as Response, () => {
    authNext = true;
  });
  assert.equal(authNext, true);
  assert.equal(reqAuth.authUser?.rol, "ADMINISTRADOR");

  // 3. Rol no autorizado -> 403
  const resForbidden = createMockResponse();
  let roleNext = false;
  requireRole("COCINA")(reqAuth, resForbidden as unknown as Response, () => {
    roleNext = true;
  });
  assert.equal(resForbidden.statusCode, 403);
  assert.equal(roleNext, false);

  // 4. Rol autorizado -> next()
  const resAllowed = createMockResponse();
  let allowedNext = false;
  requireRole("ADMINISTRADOR", "RECEPCION")(
    reqAuth,
    resAllowed as unknown as Response,
    () => {
      allowedNext = true;
    }
  );
  assert.equal(allowedNext, true);
});

test("OPS_THRESHOLDS y createRateLimiter protegen latencia, disponibilidad y abuso HTTP 429", () => {
  assert.ok(OPS_THRESHOLDS.latencyWarningMs < OPS_THRESHOLDS.latencyErrorMs);
  assert.ok(OPS_THRESHOLDS.errorRateWarningPct < OPS_THRESHOLDS.errorRateCriticalPct);
  assert.ok(OPS_THRESHOLDS.rtoTargetMinutes > 0 && OPS_THRESHOLDS.rpoTargetHours > 0);

  const limiter = createRateLimiter({ windowMs: 10000, max: 2, message: "Limite excedido" });
  const req = { ip: "127.0.0.1", socket: { remoteAddress: "127.0.0.1" } } as unknown as AuthenticatedRequest;
  let passed = 0;

  limiter(req, createMockResponse() as unknown as Response, () => {
    passed += 1;
  });
  limiter(req, createMockResponse() as unknown as Response, () => {
    passed += 1;
  });
  const blockedRes = createMockResponse();
  limiter(req, blockedRes as unknown as Response, () => {
    passed += 1;
  });

  assert.equal(passed, 2);
  assert.equal(blockedRes.statusCode, 429);
});

test("verifyBackupSnapshotIntegrity valida firma SHA-256 y rechaza archivos alterados", () => {
  const generatedAt = "2026-12-12T22:00:00.000Z";
  const tableCounts = { producto: 1 };
  const tables = { producto: [{ id_producto: 1, nombre: "Chaufa de Pollo" }] };
  const checksumSha256 = createHash("sha256")
    .update(JSON.stringify({ generatedAt, tableCounts, tables }))
    .digest("hex");

  assert.doesNotThrow(() => {
    verifyBackupSnapshotIntegrity({ generatedAt, checksumSha256, tableCounts, tables });
  });

  assert.throws(
    () => {
      verifyBackupSnapshotIntegrity({
        generatedAt,
        checksumSha256,
        tableCounts,
        tables: { producto: [{ id_producto: 1, nombre: "Alterado" }] }
      });
    },
    /SHA-256/i
  );
});
