FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false
WORKDIR /engine
COPY requirements.txt .
COPY analysis/requirements.txt analysis/
RUN pip install --only-binary=:all: --disable-pip-version-check --no-cache-dir -r analysis/requirements.txt
COPY recognize.py .
COPY analysis/*.py analysis/
CMD ["python","-m","analysis.server"]
