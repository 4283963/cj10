import json
import time
import logging
from typing import Any, Dict, List, Optional
import redis
from redis.exceptions import RedisError, ConnectionError

logger = logging.getLogger(__name__)


class RedisClient:
    _instance = None

    def __init__(self, config: Dict[str, Any]):
        self.config = config
        self._pool = None
        self._client = None
        self._connect()

    @classmethod
    def get_instance(cls, config: Dict[str, Any] = None) -> "RedisClient":
        if cls._instance is None and config is not None:
            cls._instance = cls(config)
        return cls._instance

    def _connect(self):
        try:
            self._pool = redis.ConnectionPool(
                host=self.config.get("host", "localhost"),
                port=self.config.get("port", 6379),
                password=self.config.get("password"),
                db=self.config.get("db", 0),
                max_connections=self.config.get("max_connections", 10),
                socket_timeout=self.config.get("socket_timeout", 5),
                socket_connect_timeout=self.config.get("socket_connect_timeout", 5),
                decode_responses=True,
            )
            self._client = redis.Redis(connection_pool=self._pool)
            self._client.ping()
            logger.info("Redis connected successfully")
        except RedisError as e:
            logger.error(f"Failed to connect to Redis: {e}")
            raise

    def _reconnect(self, max_retries: int = 3, delay: float = 1.0):
        for attempt in range(max_retries):
            try:
                if self._client:
                    self._client.close()
                self._connect()
                return True
            except RedisError as e:
                logger.warning(f"Redis reconnect attempt {attempt + 1} failed: {e}")
                time.sleep(delay * (attempt + 1))
        logger.error("Redis reconnection failed after all attempts")
        return False

    def _execute_with_retry(self, func, *args, **kwargs):
        max_retries = 3
        for attempt in range(max_retries):
            try:
                return func(*args, **kwargs)
            except (ConnectionError, redis.TimeoutError) as e:
                logger.warning(f"Redis operation failed, attempt {attempt + 1}: {e}")
                if attempt < max_retries - 1:
                    self._reconnect()
                else:
                    raise

    def get_client(self) -> redis.Redis:
        return self._client

    def brpop(self, key: str, timeout: int = 0) -> Optional[str]:
        try:
            result = self._execute_with_retry(self._client.brpop, key, timeout)
            if result:
                return result[1]
            return None
        except RedisError as e:
            logger.error(f"BRPOP error on key {key}: {e}")
            return None

    def lpush(self, key: str, value: str) -> Optional[int]:
        try:
            return self._execute_with_retry(self._client.lpush, key, value)
        except RedisError as e:
            logger.error(f"LPUSH error on key {key}: {e}")
            return None

    def set(self, key: str, value: str, ex: int = None) -> bool:
        try:
            self._execute_with_retry(self._client.set, key, value, ex=ex)
            return True
        except RedisError as e:
            logger.error(f"SET error on key {key}: {e}")
            return False

    def set_json(self, key: str, value: Dict, ex: int = None) -> bool:
        try:
            json_value = json.dumps(value, ensure_ascii=False)
            return self.set(key, json_value, ex=ex)
        except (json.JSONEncodeError, TypeError) as e:
            logger.error(f"JSON encode error for key {key}: {e}")
            return False

    def get(self, key: str) -> Optional[str]:
        try:
            return self._execute_with_retry(self._client.get, key)
        except RedisError as e:
            logger.error(f"GET error on key {key}: {e}")
            return None

    def get_json(self, key: str) -> Optional[Dict]:
        value = self.get(key)
        if value:
            try:
                return json.loads(value)
            except json.JSONDecodeError as e:
                logger.error(f"JSON decode error for key {key}: {e}")
                return None
        return None

    def hset(self, name: str, key: str, value: str) -> bool:
        try:
            self._execute_with_retry(self._client.hset, name, key, value)
            return True
        except RedisError as e:
            logger.error(f"HSET error on {name}/{key}: {e}")
            return False

    def hset_json(self, name: str, key: str, value: Dict) -> bool:
        try:
            json_value = json.dumps(value, ensure_ascii=False)
            return self.hset(name, key, json_value)
        except (json.JSONEncodeError, TypeError) as e:
            logger.error(f"JSON encode error for {name}/{key}: {e}")
            return False

    def hget(self, name: str, key: str) -> Optional[str]:
        try:
            return self._execute_with_retry(self._client.hget, name, key)
        except RedisError as e:
            logger.error(f"HGET error on {name}/{key}: {e}")
            return None

    def hgetall(self, name: str) -> Dict:
        try:
            return self._execute_with_retry(self._client.hgetall, name)
        except RedisError as e:
            logger.error(f"HGETALL error on {name}: {e}")
            return {}

    def expire(self, key: str, seconds: int) -> bool:
        try:
            self._execute_with_retry(self._client.expire, key, seconds)
            return True
        except RedisError as e:
            logger.error(f"EXPIRE error on key {key}: {e}")
            return False

    def delete(self, key: str) -> bool:
        try:
            self._execute_with_retry(self._client.delete, key)
            return True
        except RedisError as e:
            logger.error(f"DELETE error on key {key}: {e}")
            return False

    def publish(self, channel: str, message: str) -> Optional[int]:
        try:
            return self._execute_with_retry(self._client.publish, channel, message)
        except RedisError as e:
            logger.error(f"PUBLISH error on channel {channel}: {e}")
            return None

    def publish_json(self, channel: str, message: Dict) -> Optional[int]:
        try:
            json_message = json.dumps(message, ensure_ascii=False)
            return self.publish(channel, json_message)
        except (json.JSONEncodeError, TypeError) as e:
            logger.error(f"JSON encode error for channel {channel}: {e}")
            return None

    def sadd(self, key: str, *values: str) -> Optional[int]:
        try:
            return self._execute_with_retry(self._client.sadd, key, *values)
        except RedisError as e:
            logger.error(f"SADD error on key {key}: {e}")
            return None

    def srem(self, key: str, *values: str) -> Optional[int]:
        try:
            return self._execute_with_retry(self._client.srem, key, *values)
        except RedisError as e:
            logger.error(f"SREM error on key {key}: {e}")
            return None

    def smembers(self, key: str) -> set:
        try:
            return self._execute_with_retry(self._client.smembers, key)
        except RedisError as e:
            logger.error(f"SMEMBERS error on key {key}: {e}")
            return set()

    def exists(self, key: str) -> bool:
        try:
            return self._execute_with_retry(self._client.exists, key) > 0
        except RedisError as e:
            logger.error(f"EXISTS error on key {key}: {e}")
            return False

    def incr(self, key: str) -> Optional[int]:
        try:
            return self._execute_with_retry(self._client.incr, key)
        except RedisError as e:
            logger.error(f"INCR error on key {key}: {e}")
            return None

    def close(self):
        try:
            if self._client:
                self._client.close()
            if self._pool:
                self._pool.disconnect()
            logger.info("Redis connection closed")
        except Exception as e:
            logger.error(f"Error closing Redis connection: {e}")
