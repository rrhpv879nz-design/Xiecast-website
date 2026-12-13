FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY watch.py .
ENV PORT=8080 FEED_INTERVAL=15 CAMERA_INTERVAL=30 CAMERA_BATCH=40 CAMERA_MAX=240
EXPOSE 8080
CMD ["python", "watch.py"]
