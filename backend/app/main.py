
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.agent import router as agent_router
from app.api.analysis import router as analysis_router
from app.api.cleaning import router as cleaning_router
from app.api.datasets import router as datasets_router
from app.api.ml import router as ml_router
from app.api.verification import router as verification_router
from app.api.workspace import router as workspace_router
from app.config import get_settings
from app.data_engine.validation import DatasetValidationError

settings = get_settings()

app = FastAPI(
    title="Varianalyst",
    description="Evidence-Verified Autonomous AI Data Analytics Platform",
    version="0.7.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(DatasetValidationError)
async def dataset_validation_exception_handler(
    _request: Request,
    exc: DatasetValidationError,
) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": exc.message,
            "error_code": exc.error_code,
        },
    )


app.include_router(datasets_router)
app.include_router(analysis_router)
app.include_router(cleaning_router)
app.include_router(ml_router)
app.include_router(verification_router)
app.include_router(agent_router)
app.include_router(workspace_router)


@app.get("/")
def home():
    return {
        "project": "Varianalyst",
        "message": "Welcome to Varianalyst!",
        "status": "Backend is running",
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "application": "Varianalyst",
    }
