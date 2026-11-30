# 전국 도시정비사업 데이터 수집

## 대시보드

| 프로젝트 | 링크 |
| --- | --- |
| 작성자 | [@jinawinwin](https://github.com/jinawinwin) |
| Repository | [HSC-Class01/LJY_citymaintenance](https://github.com/HSC-Class01/LJY_citymaintenance) |
| Dashboard | [전국 도시정비사업 시각화·기초 통계](https://hsc-class01.github.io/LJY_citymaintenance/) |
| 배포 상태 | [Build and deploy city dashboard](https://github.com/HSC-Class01/LJY_citymaintenance/actions/workflows/dashboard.yml) |

시도·사업유형·현재 추진단계·공급 예정 세대수 분포 그래프와 지역×사업유형 표를 제공합니다.
지역·유형·단계·검색 조건과 중복 제외 조건을 바꾸면 그래프와 통계가 함께 갱신됩니다.
필터링한 데이터는 CSV로, 개별 그래프는 SVG로 내려받을 수 있습니다.

| 전국 원본 기준 기본 통계 | 값 |
| --- | ---: |
| 전체 행 수 (완전 중복 1행 포함) | 1,566건 |
| 시도 수 | 17개 |
| 양수 세대수 기재 행 | 1,134건 |
| 기재된 공급 예정 세대수 합계 | 1,433,482세대 |
| 양수 세대수 평균 | 1,264.1세대 |
| 양수 세대수 중앙값 | 930.5세대 |

0 기재 364행·해당없음 68행을 별도로 표시합니다. 합계·평균·중앙값 카드에는 양수만 사용하며,
통계표에서는 0을 포함한 숫자값 1,498행의 통계도 함께 제공합니다. 예정 물량을 확정 공급량으로 해석하지 않습니다.

![시도별 도시정비사업 분포](docs/figures/regions.svg)

[사업유형별 그래프](docs/figures/types.svg) · [단계별 그래프](docs/figures/stages.svg) · [전국 기본 통계 JSON](docs/statistics.json)

대시보드는 데이터·화면 코드 변경과 수집 워크플로 성공 후 다시 빌드·배포됩니다.
배포 후에는 실제 공개 URL의 HTML, JavaScript, CSS, CSV 및 통계 JSON 응답을 자동 점검합니다.
최초 배포에는 저장소 **Settings → Pages → Source → GitHub Actions** 설정이 필요합니다.
로컬에서는 `python scripts/build_dashboard.py`로 `docs/`를 생성하고,
`node --test tests/dashboard.test.mjs`로 통계·필터 계산을 검증할 수 있습니다.


[![수집 실행](https://github.com/HSC-Class01/LJY_citymaintenance/actions/workflows/collect.yml/badge.svg)](https://github.com/HSC-Class01/LJY_citymaintenance/actions/workflows/collect.yml)

국토교통부가 공공데이터포털에 공개한 **전국 도시정비사업 통합 데이터**를 수집하는 프로젝트입니다.
재개발·재건축·주거환경개선사업 구역의 공식 CSV 전체를 다운로드하고 원본과 분석용 파일을 함께 저장합니다.

| 항목 | 내용 |
| --- | --- |
| 제공기관 | 국토교통부 |
| 데이터 | [전국 도시정비사업 통합 데이터 (15160169)](https://www.data.go.kr/data/15160169/fileData.do) |
| 제공 형식·갱신 주기 | CSV · 연간 |
| 최초 확인한 파일명 날짜 표기 | 20260518 (현재 수집일과 다름) |
| 최초 확인한 포털 전체 행 수 | 1,566건 (실제 수집 결과는 아래 보고서 참조) |
| 이용허락범위 | 공공데이터포털 표기: 이용허락범위 제한 없음 |
| 인증키 | 공식 CSV 파일 다운로드에는 불필요 |

## 수집 결과와 파일

**2026년 11월 30일(KST), 전국 17개 시도 1,566건 수집·검증 완료.**
포털에 표시된 전체 행 수와 일치하며, [첫 수집 실행](https://github.com/HSC-Class01/LJY_citymaintenance/actions/runs/46343521598)이 성공했습니다.
원본의 완전히 같은 중복 행 1건과 사업시행자 미기재 6건을 보존했습니다.

아래 파일에서 데이터를 확인할 수 있습니다. [Actions 실행 내역](https://github.com/HSC-Class01/LJY_citymaintenance/actions/workflows/collect.yml)에서 이후 수집 결과도 확인할 수 있습니다.

| 파일 | 내용 |
| --- | --- |
| [수집 결과](data/REPORT.md) | 수집일, 실제 행 수, 시도별 건수 |
| [분석용 CSV](data/processed/citymaintenance.csv) | 한글 엑셀 호환 UTF-8 BOM, 원문 7개 항목과 세대수 파생 항목 |
| [분석용 JSON](data/processed/citymaintenance.json) | 같은 데이터를 JSON으로 제공 |
| [다운로드 원본](data/raw/) | 다운로드한 CSV 바이트를 수정 없이 보존; 해시가 바뀌면 새 파일 추가 |
| [메타데이터](data/metadata.json) | 출처, 파일 식별자, 실제 다운로드 URL, 수집 시각, SHA-256, 품질 검사 |
| [수집 코드](scripts/collect.py) | Python 표준 라이브러리만 사용 |

## 항목

| 항목 | 설명 |
| --- | --- |
| 시도 | 정비구역이 속한 시도 |
| 시군구 | 정비구역이 속한 시군구 |
| 구역명칭 | 정비구역 이름 |
| 현 사업추진단계 | 원본의 사업 진행 단계와 코드 |
| 사업유형 | 재개발·재건축·주거환경개선 등의 유형과 코드 |
| 사업시행자 | 조합·토지등소유자·공공 등 시행 주체와 코드 |
| 공급 예정 세대수 | 원본 값 보존; 0·해당없음·빈 값을 구분 |
| 공급예정세대수_수치 | 정수로 변환 가능한 값만 입력; 나머지는 CSV 빈 값·JSON null |
| 공급예정세대수_상태 | 수치 기재·0으로 기재·해당없음·미기재·미정·기타 비수치 구분 |

## 다시 수집하기

GitHub의 **Actions → Collect city maintenance data → Run workflow**를 실행합니다.
최초 코드 반영과 수집 코드·설정 변경 시에도 자동 실행됩니다. 정기 예약 실행은 설정하지 않았습니다.
원본은 연간 갱신 자료이므로 수집을 다시 실행해도 원본 내용이 같으면 데이터 커밋을 만들지 않습니다.

로컬에서는 Python 3.10 이상으로 실행합니다.

```bash
python scripts/collect.py
```

수집기는 상세 페이지에서 파일 식별자를 찾고, 포털의 공식 파일 다운로드 절차로 전체 CSV를 받습니다.
미리보기 표는 수집에 사용하지 않습니다. 필수 컬럼·한글 인코딩·행 구조·전체 행 수를 검사한 뒤 데이터를 저장합니다.
다운로드·검증이 실패하면 워크플로가 실패로 표시되며 기존 데이터는 유지됩니다.

## 해석 시 유의점

- 파일명 날짜, 포털 수정일, 실제 수집일은 서로 다를 수 있습니다. 원본 파일명 날짜를 오늘 기준 현황으로 해석하지 않습니다.
- 세대수의 `0`은 원본에 0으로 기재되었다는 의미로 보존합니다. 미정·해당없음·미기재를 0으로 바꾸지 않습니다.
- 동일한 행도 원본 그대로 보존하고 중복 건수를 별도로 기록합니다. 구역 이름만으로 사업을 병합하지 않습니다.
- 주소·좌표·인가일 이력이 없는 기본 목록입니다. 사업 소요 기간, 지도상 정확한 위치, 확정 공급량은 추가 자료가 필요합니다.

출처: 국토교통부, 공공데이터포털 「전국 도시정비사업 통합 데이터」.
