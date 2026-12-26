from django.http import Http404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.request import get_client_ip
from apps.schools.tenancy import SchoolScopedMixin

from .models import StudentRequest
from .permissions import IsStudent
from .serializers import StudentRequestCreateSerializer, StudentRequestSerializer
from .services import RequestError, cancel_request, submit_request


class OwnRequestsMixin(SchoolScopedMixin):
    """School isolation comes from SchoolScopedMixin; this adds student isolation."""

    permission_classes = [IsStudent]
    serializer_class = StudentRequestSerializer
    queryset = StudentRequest.objects.all()

    def get_queryset(self):
        return super().get_queryset().filter(student=self.request.user)


class StudentRequestListView(OwnRequestsMixin, ListAPIView):
    @extend_schema(request=StudentRequestCreateSerializer, responses={201: StudentRequestSerializer})
    def post(self, request):
        serializer = StudentRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        created = submit_request(
            student=request.user, ip=get_client_ip(request), **serializer.validated_data
        )
        return Response(StudentRequestSerializer(created).data, status=status.HTTP_201_CREATED)


class StudentRequestDetailView(OwnRequestsMixin, RetrieveAPIView):
    pass


class StudentRequestCancelView(APIView):
    permission_classes = [IsStudent]

    @extend_schema(request=None, responses=StudentRequestSerializer)
    def post(self, request, pk):
        try:
            cancelled = cancel_request(
                student=request.user, request_id=pk, ip=get_client_ip(request)
            )
        except StudentRequest.DoesNotExist as error:
            raise Http404 from error
        except RequestError as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(StudentRequestSerializer(cancelled).data)
