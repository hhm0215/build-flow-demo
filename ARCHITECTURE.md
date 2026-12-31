# BuildFlow 아키텍처 (공개용 요약)

> 공개 데모 저장소에 함께 올리는 문서다. 설계와 판단 근거만 담고, 운영 정보(주소·포트·접속 경로·외부 연동 입구·백업 위치·보안 운영 절차)는 넣지 않는다. 고칠 때도 이 원칙을 지킨다.

소규모 시공업체(1~10인)가 현장별 문서(공내역서·견적서·세금계산서·하자보증보험)와 돈의 흐름(매입·입출금·미수금)을 한곳에서 관리하는 업무 도구다. 실제 회사 업무에 쓰면서, 백엔드 설계를 연습하는 포트폴리오로도 관리한다.

## 1. 전체 구조

```
[브라우저]
    │
    ▼
[frontend: React + Nginx] ──/api──▶ [gateway: Spring Cloud Gateway, JWT 검증]
                                            │
     ┌──────────┬──────────┬──────────┬─────┴────┬──────────────┬──────────┬──────────┐
     ▼          ▼          ▼          ▼          ▼              ▼          ▼          ▼
   auth     estimate     site     purchase     tax       notification    chat      print
  (인증)    (견적·공내역) (현장·손익)  (매입)   (세금계산서·  (알림·보증보험)  (AI 챗봇)   (인쇄)
                                            입출금·미수금)
     │          │          │          │          │              │
     └──────────┴──── MySQL (서비스마다 스키마 분리) ───────────┘
                         Kafka (이벤트) · Redis (토큰 상태)
     인프라: Eureka (서비스 찾기) · Config Server (설정) · Zipkin (요청 추적)
```

- 브라우저는 frontend 하나만 보고, API는 모두 gateway를 거친다. 업무 서비스는 gateway 뒤에만 있다.
- 서비스끼리 다른 서비스의 DB를 직접 읽지 않는다. API(OpenFeign)나 이벤트(Kafka)로만 주고받는다.

## 2. 기술

| 영역 | 사용 |
|---|---|
| 백엔드 | Java 17, Spring Boot 3.3, Spring Cloud 2023 (Gateway·Eureka·Config·OpenFeign), JPA, Gradle 멀티프로젝트 |
| 메시지 | Kafka (KRaft) |
| 저장 | MySQL 8 (서비스별 스키마), Redis 7 |
| 프론트 | React 18, TypeScript, Vite, Ant Design, AG Grid Community(목록 표), Zustand, TanStack Query, MSW |
| AI | Claude API (챗봇의 도구 호출), 로컬 모델 (문서 판독) |
| 실행 | Docker Compose 풀스택 |

## 3. 서비스 간 통신

**동기 (OpenFeign)**: 답이 바로 필요할 때 쓴다.
- 챗봇이 현장·견적·세금계산서 자료를 조회할 때
- 매입·견적·세금계산서·보증을 저장하기 전에 현장이 실제로 있는지 확인할 때

**비동기 (Kafka)**: "이런 일이 있었다"고 알리기만 하면 될 때 쓴다.

| 이벤트 | 보내는 곳 → 받는 곳 | 용도 |
|---|---|---|
| `estimate.parsed` / `estimate.deleted` | estimate → site, notification | 손익 다시 계산, 알림 |
| `purchase.registered` / `updated` / `deleted` | purchase → site, notification | 현장 원가 반영, 알림 |
| `tax.sales.registered` / `updated` / `deleted` | tax → site | 현장 매출 반영 |
| `tax.registered` / `tax.payment.confirmed` | tax → notification | 알림 |

메시지 형식은 `{ eventId, eventType, timestamp, payload }`로 모두 같다.

## 4. 설계 판단

1. **Database per Service, 한 MySQL 인스턴스.** 서비스마다 스키마를 나눠 독립 배포가 가능하게 하되, 소규모 운영 비용에 맞춰 인스턴스는 하나만 둔다. 여러 서비스에 걸친 조회는 DB 조인 대신 API를 모아서 만든다(API Composition).
2. **Transactional Outbox + eventId 멱등 처리.** 업무 저장과 이벤트 기록을 같은 DB 거래로 묶고, 따로 발행한다. 받는 쪽은 처리한 eventId를 기록해 같은 이벤트를 두 번 반영하지 않는다. 발행 대기와 broker 확인(ACK) 대기 시간은 각각 따로 제한한다.
3. **revision 기반 projection.** 매입·매출 이벤트는 바뀐 값만이 아니라 그 시점의 전체 상태와 증가하는 revision을 싣는다. 받는 쪽은 더 높은 revision만 받아들여서, 순서가 뒤바뀌거나 다시 보내도 손익이 틀어지지 않는다. 삭제도 tombstone으로 남긴다.
4. **손익 계산 기준.** 매출은 매출 세금계산서 공급가액의 합이고, 견적 합계는 참고값이다. 마진은 매출에서 매입을 뺀 값이고, 미수금은 세금계산서 금액에서 입금 확인 금액을 뺀 값이다. 계산서가 없는 현장은 평균 마진에서 뺀다.
5. **원본과 해석 분리.** 올린 파일(엑셀·PDF·은행/홈택스 원본)은 바꾸지 않고 체크섬과 출처를 남긴다. AI나 파서가 읽어 낸 결과는 따로 저장하고, 사람이 확인한 이력을 남긴다. 같은 파일을 다시 올려도 이미 있는 줄은 중복으로 빼고 새 줄만 넣는다.
6. **삭제 대신 보관.** 현장·거래처는 지우지 않고 보관했다가 되살릴 수 있다.
7. **변경 기록 공통 모듈.** Hibernate 이벤트로 저장·수정·삭제를 문서 단위로 묶어, 같은 거래 안에서 기록한다. 사람이 고쳤는지, 챗봇이 고쳤는지도 구분해 남긴다.
8. **AI 챗봇은 근거 기반.** 벡터 DB 없이 도구 호출로 실제 업무 자료를 조회해서 답한다. 업무와 상관없는 질문이나 설정을 보여 달라는 요청은 한 문장으로 거절한다. 자료를 바꾸거나 인쇄하는 일은 사용자가 확인한 뒤에만 한다. 이런 경계는 공격 시험(prompt injection 등)으로 회귀 검증한다.
9. **인쇄 서비스.** 파일이나 목록을 PDF 하나로 바꾸고, 미리보기와 실제 인쇄가 같은 PDF를 쓴다. 문서의 매크로와 바깥 링크는 막는다.
10. **금액 경계 검증.** 화면 검증만 믿지 않는다. 서버가 DB의 DECIMAL 자릿수에 맞춰 범위를 확인하고, 극단값 저장 시험을 둔다.

## 5. 품질 관리

- 백엔드: JUnit 5와 Mockito 단위 시험, 필요한 곳에는 MySQL 통합 시험
- 프론트: Vitest와 Testing Library 시험, ESLint 경고 0
- 코드를 바꿀 때마다 계획, 구현, 정적 점검, 시험, 기록(백로그·진행·회고)의 순서로 작업한다.

## 6. 이 데모에 대해

데모는 서버 없이 브라우저 안의 가상 데이터(MSW)로만 동작하는 정적 사이트다. 실제 서버 주소, 비밀값, 소스맵, 실데이터는 들어 있지 않다.
