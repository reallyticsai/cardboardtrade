"""One upper limit for every request body, checked before any route or sign-in code reads it."""
from fastapi.responses import JSONResponse

MAX_BODY_BYTES = 24 * 1024 * 1024  # the console proxy allows 22 MB


class BodyTooLarge(Exception):
    pass


class BodyLimit:
    def __init__(self, app, maximum=MAX_BODY_BYTES):
        self.app, self.maximum = app, maximum

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        refuse = JSONResponse({'detail': 'Request is too large'}, status_code=413)
        length = dict(scope['headers']).get(b'content-length', b'0')
        if not length.isdigit() or int(length) > self.maximum:
            return await refuse(scope, receive, send)
        size, started, exceeded = 0, False, False

        async def limited():
            nonlocal size, exceeded
            message = await receive()
            size += len(message.get('body', b''))
            if size > self.maximum:
                exceeded = True
                raise BodyTooLarge
            return message

        async def reply(message):
            nonlocal started
            if exceeded and not started:
                return  # the parser turned the limit into its own error; the 413 below replaces it
            started = True
            await send(message)

        try:
            await self.app(scope, limited, reply)
        except BodyTooLarge:
            pass
        if exceeded and not started:
            await refuse(scope, receive, send)
