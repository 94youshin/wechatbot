import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'

import {
  classifyWechatRuntimeError,
  createWechatHealthMonitor,
  parseHeartbeatStatus,
} from '../src/wechatHealthMonitor.js'

test('parses puppet heartbeat status', () => {
  assert.equal(parseHeartbeatStatus('heartbeat@puppet-wechat4u:normal'), 'normal')
  assert.equal(parseHeartbeatStatus('heartbeat@puppet-wechat4u:logout'), 'logout')
  assert.equal(parseHeartbeatStatus('something else'), 'unknown')
})

test('classifies known wechat4u assertion errors', () => {
  const sessionError = {
    name: 'AssertionError',
    code: 2,
    stack: 'wechat4u/lib/core.js',
    message: '1102 == 0',
  }
  const transientError = {
    name: 'AssertionError',
    code: 2,
    stack: 'wechat4u/lib/core.js',
    message: '-1 == 0',
  }

  assert.equal(classifyWechatRuntimeError(sessionError), 'session')
  assert.equal(classifyWechatRuntimeError(transientError), 'transient')
  assert.equal(classifyWechatRuntimeError(new Error('boom')), 'fatal')
})

test('exits when heartbeat is stale', () => {
  const bot = new EventEmitter()
  bot.isLoggedIn = true
  const exits = []
  const monitor = createWechatHealthMonitor(bot, {
    now: () => 1_000,
    exit: (code) => exits.push(code),
    heartbeatTimeoutMs: 100,
    checkIntervalMs: 10,
    setInterval: () => 1,
    clearInterval: () => {},
  })

  bot.emit('heartbeat', 'heartbeat@puppet-wechat4u:normal')
  monitor.check(1_101)

  assert.deepEqual(exits, [21])
})

test('exits on logout but ignores transient wechat4u errors', () => {
  const bot = new EventEmitter()
  bot.isLoggedIn = true
  const exits = []
  createWechatHealthMonitor(bot, {
    now: () => 1_000,
    exit: (code) => exits.push(code),
    setInterval: () => 1,
    clearInterval: () => {},
  })

  bot.emit('error', {
    name: 'AssertionError',
    code: 2,
    stack: 'wechat4u/lib/core.js',
    message: '3 == 0',
  })
  bot.emit('logout', { name: () => 'bot' })

  assert.deepEqual(exits, [22])
})

test('calls session error hook before exiting on login state errors', () => {
  const bot = new EventEmitter()
  const exits = []
  const sessionErrors = []
  createWechatHealthMonitor(bot, {
    now: () => 1_000,
    exit: (code) => exits.push(code),
    onSessionError: (error) => sessionErrors.push(error.message),
    setInterval: () => 1,
    clearInterval: () => {},
  })

  bot.emit('error', {
    name: 'AssertionError',
    code: 2,
    stack: 'wechat4u/lib/core.js',
    message: '1102 == 0',
  })

  assert.deepEqual(sessionErrors, ['1102 == 0'])
  assert.deepEqual(exits, [20])
})
